/**
 * Align a BPS-format score (notes.csv: onset beat, MIDI, morphetic, duration beats, staff, measure) to a recording by subsequence DTW
 * of the score's sounding pitch classes against our own chroma, then score the engine against the expert chord analysis (chords.csv:
 * onset, offset, key, degree, quality, inversion, numeral): chords, key per section, tempo.
 * Usage: npx tsx scripts/eval/score-align-bps.ts notes.csv chords.csv audio.wav out.csv
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { analyse, OWN_KEY_OPTIONS } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { parseChord } from '../../src/mcore/core/chords';
import { keyPath } from '../../src/mcore/core/key';
import { windowChromas } from '../../src/mcore/core/pitch';

const [notesF, chordsF, wav, out] = process.argv.slice(2), SR = 44100, SLOT = 0.5; // score slot, crotchet beats
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const LET: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 11];
const csv = (f: string) => readFileSync(f, 'utf8').trim().split('\n').map((l) => l.split(','));
const notes = csv(notesF).map((r) => ({ on: +r[0], pc: +r[1] % 12, midi: +r[1], dur: +r[3] }));
const keyOf = (k: string) => ({ tonic: (LET[k[0].toLowerCase()] + (k.includes('+') ? 1 : k.includes('-') ? -1 : 0) + 12) % 12, minor: k[0] === k[0].toLowerCase() });
const deg = (d: number, minor: boolean) => (d < 0 ? (minor ? MIN : MAJ)[-d - 1] - 1 : (minor ? MIN : MAJ)[d - 1]);
const chords = csv(chordsF).map((r) => {
  const k = keyOf(r[2]), parts = r[3].split('/').map(Number);
  let root = k.tonic;
  if (parts.length === 2) root = (k.tonic + deg(parts[1], k.minor) + MAJ[parts[0] - 1]) % 12; else root = (k.tonic + deg(parts[0], k.minor) + 12) % 12;
  const q = r[4], cls = ['M', 'D7', 'M7', 'a'].includes(q) ? 'maj' : ['m', 'm7'].includes(q) ? 'min' : 'dim';
  return { on: +r[0], off: +r[1], key: `${NAMES[k.tonic]} ${k.minor ? 'minor' : 'major'}`, root, cls, label: `${NAMES[root]}${cls === 'min' ? 'm' : cls === 'dim' ? '°' : ''}${q.includes('7') ? '7' : ''}`, rn: r[6] };
});
const beats = Math.max(...notes.map((n) => n.on + n.dur)), N = Math.ceil(beats / SLOT);
const tmpl = Array.from({ length: N }, () => new Float64Array(12));
for (let i = 0; i < N; i++) {
  const a = i * SLOT, b = a + SLOT; let low = 999;
  for (const n of notes) { const o = Math.min(b, n.on + n.dur) - Math.max(a, n.on); if (o > 0) { tmpl[i][n.pc] += o; low = Math.min(low, n.midi); } }
  if (low < 999) tmpl[i][low % 12] += 0.5 * SLOT;
}
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', wav, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), dur = mono.length / SR;
const f = extractChromaOwn(mono, SR), W = Math.max(1, Math.round(0.25 / f.frameSeconds)), ws = W * f.frameSeconds;
const aud: Float64Array[] = [];
for (let i = 0; i + W <= f.chroma.length; i += W) { const v = new Float64Array(12); for (let j = i; j < i + W; j++) for (let k = 0; k < 12; k++) v[k] += f.chroma[j][k] + 0.5 * f.bass[j][k]; aud.push(v); }
const cos = (a: Float64Array, b: Float64Array) => { let d = 0, x = 0, y = 0; for (let k = 0; k < 12; k++) { d += a[k] * b[k]; x += a[k] * a[k]; y += b[k] * b[k]; } return x > 1e-12 && y > 1e-12 ? 1 - d / Math.sqrt(x * y) : 0.5; };
// subsequence DTW: the score may start and end anywhere in the recording (silence, talk, applause)
const M = aud.length, ix = (i: number, j: number) => i * (M + 1) + j, C = new Float64Array((N + 1) * (M + 1)).fill(Infinity), P = new Int8Array((N + 1) * (M + 1));
for (let j = 0; j <= M; j++) C[ix(0, j)] = 0;
for (let i = 1; i <= N; i++) for (let j = 1; j <= M; j++) {
  const d = cos(tmpl[i - 1], aud[j - 1]), a = C[ix(i - 1, j - 1)], b = C[ix(i - 1, j)] + 0.3, c = C[ix(i, j - 1)] + 0.05;
  const mn = Math.min(a, b, c); C[ix(i, j)] = d + mn; P[ix(i, j)] = mn === a ? 0 : mn === b ? 1 : 2;
}
let jEnd = 1; for (let j = 1; j <= M; j++) if (C[ix(N, j)] < C[ix(N, jEnd)]) jEnd = j;
const slotT = new Float64Array(N + 1).fill(NaN);
for (let i = N, j = jEnd; i > 0 && j > 0;) { slotT[i - 1] = (j - 1) * ws; const p = P[ix(i, j)]; if (p === 0) { i--; j--; } else if (p === 1) i--; else j--; }
slotT[N] = jEnd * ws;
const tOf = (beat: number) => { const i = Math.min(N, Math.max(0, beat / SLOT)), a = Math.floor(i); return a >= N ? slotT[N] : slotT[a] + (i - a) * (slotT[a + 1] - slotT[a]); };
const ev = chords.map((c) => ({ ...c, start: tOf(c.on), end: tOf(c.off) }));
writeFileSync(out, 'start,end,key,chord,numeral\n' + ev.map((e) => `${e.start.toFixed(2)},${e.end.toFixed(2)},${e.key},${e.label},${e.rn}`).join('\n') + '\n');
const t0 = tOf(0), t1 = tOf(beats);
console.log(`score found at ${t0.toFixed(1)}-${t1.toFixed(1)} s of ${dur.toFixed(0)} s · mean tempo ${(beats / 2 / ((t1 - t0) / 60)).toFixed(1)} minims/min = ${(beats * 3 / ((t1 - t0) / 60)).toFixed(0)} triplet quavers/min`);
console.log('bar starts:', [1, 5, 10, 15, 23, 28, 32, 42, 49, 60, 66].map((m) => { const b = (m - 1) * 4; return `${m}@${tOf(b).toFixed(0)}s`; }).join(' '));
// truth key sections
const ks: { key: string; start: number; end: number }[] = [];
for (const e of ev) { const l = ks[ks.length - 1]; if (l && l.key === e.key) l.end = e.end; else ks.push({ key: e.key, start: e.start, end: e.end }); }
console.log('truth keys:', ks.map((k) => `${k.key} ${k.start.toFixed(0)}-${k.end.toFixed(0)}`).join(' → '));
// engine
const win = Math.max(1, Math.round(5 / f.frameSeconds));
const path = keyPath(windowChromas(f.chroma, f.energy, win), win * f.frameSeconds, windowChromas(f.bass, f.energy, win), OWN_KEY_OPTIONS);
console.log('engine keys:', path.map((x) => `${x.key} ${x.start.toFixed(0)}-${x.end.toFixed(0)}`).join(' → '));
const all: { chord: string; start: number; end: number }[] = [], perMin: string[] = [];
for (let s0 = 0; s0 * SR < mono.length - 5 * SR; s0 += 60) {
  const x = mono.subarray(s0 * SR, Math.min(mono.length, (s0 + 60) * SR));
  const r = analyse({ left: x, right: x, sampleRate: SR, fileName: 'f', fileDurationSeconds: dur, fileSampleRate: null, fileChannels: 1, regionStart: s0 }, () => {}, {});
  for (const sp of r.chords.spans) all.push({ chord: sp.chord, start: sp.start + s0, end: sp.end + s0 });
  perMin.push(`${s0}s ${r.key.candidates[0].key} ${(100 * r.key.confidence).toFixed(0)}% · BPM ${r.tempo.bpm?.toFixed(1)} (${(100 * r.tempo.confidence).toFixed(0)}%)`);
}
console.log('engine per minute:\n  ' + perMin.join('\n  '));
const at = (t: number) => all.find((x) => t >= x.start && t < x.end)?.chord ?? 'N';
const engKeyAt = (t: number) => path.find((x) => t >= x.start && t < x.end)?.key ?? '';
const norm = (k: string) => k.replace('D♭', 'C♯').replace('G♭', 'F♯').replace('A♭', 'G♯');
let n = 0, rootOk = 0, nTri = 0, triOk = 0, nDim = 0, dimOk = 0, keyOk = 0;
const conf = new Map<string, number>();
for (const e of ev) for (let t = e.start; t < e.end; t += 0.1) {
  const c = parseChord(at(t)); n++; if (norm(engKeyAt(t)) === norm(e.key)) keyOk++;
  if (e.cls === 'dim') { nDim++; if (c && [0, 3, 6, 9].some((i) => (e.root + i) % 12 === c.root || (e.root + i + 8) % 12 === c.root)) dimOk++; continue; }
  if (c && c.root === e.root) rootOk++;
  nTri++; if (c && c.root === e.root && c.minor === (e.cls === 'min')) triOk++; else { const k = `${e.label}→${at(t)}`; conf.set(k, (conf.get(k) ?? 0) + 1); }
}
console.log(`engine vs score: key section ${(100 * keyOk / n).toFixed(0)}% of the time · major/minor chords: root ${(100 * rootOk / nTri).toFixed(0)}%, triad ${(100 * triOk / nTri).toFixed(0)}% · diminished chords: heard as a chord on one of its notes' dominant ${(100 * dimOk / Math.max(1, nDim)).toFixed(0)}%`);
console.log('top confusions:', [...conf].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${(v / 10).toFixed(0)}s`).join(', '));
