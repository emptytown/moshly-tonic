/** Align a MusicXML chord-symbol score to a recording (DTW of chord templates against own chroma) and score the engine's chords against it.
 * Usage: npx tsx scripts/eval/score-align.ts score.musicxml audio.wav out.csv   (transposition T at the top; set for the score at hand). */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { analyse } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { parseChord } from '../../src/mcore/core/chords';
const [xml, wav, out] = process.argv.slice(2), SR = 44100, T = 1; // transpose +1: C -> D♭
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'C♭', 'C'].map((_, i, a) => a[(i + 11) % 12]); // index by pc
const KIND: Record<string, number[]> = { major: [0, 4, 7], minor: [0, 3, 7], 'minor-seventh': [0, 3, 7, 10], dominant: [0, 4, 7, 10], diminished: [0, 3, 6], 'half-diminished': [0, 3, 6, 10] };
// score segments: each bar split evenly among its chords
const segs: { bar: number; root: number; kind: string; bass: number; label: string }[] = [];
const s = readFileSync(xml, 'utf8');
let last: (typeof segs)[0] | null = null;
for (const m of s.matchAll(/<measure number="(\d+)"[\s\S]*?<\/measure>/g)) {
  const hs = [...m[0].matchAll(/<harmony[\s\S]*?<\/harmony>/g)].map((h) => {
    const g = (re: RegExp) => h[0].match(re)?.[1];
    const root = (PC[g(/<root-step>(\w)/)!] + Number(g(/<root-alter>(-?\d)/) ?? 0) + T + 12) % 12, kind = g(/<kind[^>]*>([^<]*)/)!;
    const bs = g(/<bass-step>(\w)/), bass = bs ? (PC[bs] + Number(g(/<bass-alter>(-?\d)/) ?? 0) + T + 12) % 12 : root;
    return { bar: +m[1], root, kind, bass, label: NAMES[root] + ({ minor: 'm', 'minor-seventh': 'm7', dominant: '7', diminished: '°', 'half-diminished': 'ø' }[kind] ?? '') };
  });
  if (!hs.length && last) hs.push({ ...last, bar: +m[1] });
  // two half-bar slots per bar for alignment resolution
  const slots = hs.length === 1 ? [hs[0], hs[0]] : hs;
  for (const h of slots) segs.push(h);
  last = hs[hs.length - 1];
}
const tmpl = segs.map((g) => { const v = new Float64Array(12); for (const i of KIND[g.kind] ?? [0, 4, 7]) v[(g.root + i) % 12] += 1; v[g.bass] += 0.5; return v; });
// audio chroma in 0.5 s windows
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', wav, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const f = extractChromaOwn(mono, SR), W = Math.max(1, Math.round(0.5 / f.frameSeconds)), ws = W * f.frameSeconds;
const aud: Float64Array[] = [];
for (let i = 0; i + W <= f.chroma.length; i += W) { const v = new Float64Array(12); for (let j = i; j < i + W; j++) for (let k = 0; k < 12; k++) v[k] += f.chroma[j][k] + 0.5 * f.bass[j][k]; aud.push(v); }
const cos = (a: Float64Array, b: Float64Array) => { let d = 0, x = 0, y = 0; for (let k = 0; k < 12; k++) { d += a[k] * b[k]; x += a[k] * a[k]; y += b[k] * b[k]; } return x && y ? 1 - d / Math.sqrt(x * y) : 1; };
// subsequence-free DTW (both ends anchored), steps (1,1),(1,0),(0,1)
const N = segs.length, M = aud.length, C = new Float64Array((N + 1) * (M + 1)).fill(Infinity), P = new Int8Array((N + 1) * (M + 1));
C[0] = 0; const ix = (i: number, j: number) => i * (M + 1) + j;
for (let i = 1; i <= N; i++) for (let j = 1; j <= M; j++) {
  const d = cos(tmpl[i - 1], aud[j - 1]), a = C[ix(i - 1, j - 1)], b = C[ix(i - 1, j)] + 0.3, c = C[ix(i, j - 1)];
  const mn = Math.min(a, b, c); C[ix(i, j)] = d + mn; P[ix(i, j)] = mn === a ? 0 : mn === b ? 1 : 2;
}
const span = segs.map(() => ({ s: Infinity, e: -Infinity }));
for (let i = N, j = M; i > 0 && j > 0;) { const sp = span[i - 1]; sp.s = Math.min(sp.s, (j - 1) * ws); sp.e = Math.max(sp.e, j * ws); const p = P[ix(i, j)]; if (p === 0) { i--; j--; } else if (p === 1) i--; else j--; }
// merge back to chord events per bar
const ev: { bar: number; label: string; root: number; kind: string; start: number; end: number }[] = [];
segs.forEach((g, i) => { const l = ev[ev.length - 1]; if (l && l.bar === g.bar && l.label === g.label) l.end = Math.max(l.end, span[i].e); else ev.push({ bar: g.bar, label: g.label, root: g.root, kind: g.kind, start: span[i].s, end: Math.max(span[i].e, span[i].s) }); });
writeFileSync(out, 'bar,start,end,chord\n' + ev.map((e) => `${e.bar},${e.start.toFixed(2)},${e.end.toFixed(2)},${e.label}`).join('\n') + '\n');
const bars = new Map<number, number>(); ev.forEach((e) => { if (!bars.has(e.bar)) bars.set(e.bar, e.start); });
console.log('bar starts:', [1, 9, 15, 19, 27, 37, 43, 51, 59, 66, 72].map((b) => `${b}@${(bars.get(b) ?? NaN).toFixed(0)}s`).join(' '));
// score the engine's chords against the aligned score, frame by frame (0.1 s)
const all: { chord: string; start: number; end: number }[] = [];
for (let s0 = 0; s0 * SR < mono.length - SR; s0 += 60) { const x = mono.subarray(s0 * SR, Math.min(mono.length, (s0 + 60) * SR));
  const r = analyse({ left: x, right: x, sampleRate: SR, fileName: 'f', fileDurationSeconds: mono.length / SR, fileSampleRate: null, fileChannels: 1, regionStart: s0 }, () => {}, {});
  for (const sp of r.chords.spans) all.push({ chord: sp.chord, start: sp.start + s0, end: sp.end + s0 }); }
const at = (t: number) => all.find((x) => t >= x.start && t < x.end)?.chord ?? 'N';
console.log('engine N share', (all.filter((x) => x.chord === 'N').reduce((a, x) => a + x.end - x.start, 0) / (mono.length / SR) * 100).toFixed(0) + '%');
let n = 0, rootOk = 0, triadOk = 0, nTri = 0;
const confusion = new Map<string, number>();
for (const e of ev) for (let t = e.start; t < e.end; t += 0.1) {
  const c = parseChord(at(t)); n++;
  if (c && c.root === e.root) rootOk++;
  const minor = ['minor', 'minor-seventh'].includes(e.kind), major = ['major', 'dominant'].includes(e.kind);
  if (minor || major) { nTri++; if (c && c.root === e.root && c.minor === minor) triadOk++; else { const k = `${e.label}→${at(t)}`; confusion.set(k, (confusion.get(k) ?? 0) + 1); } }
}
console.log(`engine vs score: root ${(100 * rootOk / n).toFixed(0)}% · triad (maj/min chords only) ${(100 * triadOk / nTri).toFixed(0)}% of the time`);
console.log('top confusions (0.1 s units):', [...confusion].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${(v / 10).toFixed(0)}s`).join(', '));
