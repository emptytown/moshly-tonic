// Validate key and chord vocabulary on real songs listed in real-labels.csv. Needs ffmpeg.
//   pnpm tsx scripts/eval/real-set.ts --root /folder/with/audio [--labels scripts/eval/real-labels.csv] [--min-share 0.04]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { analyse } from '../oracle/pipeline';
import { analyse as engineAnalyse } from '../../src/mcore/bridges/tonic/analyse';
import { DEFAULT_KEY_OPTIONS, rankKeys } from '../../src/analysis/key';
import { NOTE_NAMES } from '../../src/analysis/theory';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { triadId } from './chord-names';
import { label, mirexScore, parseKey } from './score';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(opt('--root', '.')), labels = path.resolve(opt('--labels', 'scripts/eval/real-labels.csv')), minShare = Number(opt('--min-share', '0.04'));
const SR = 44100;
const ownChroma = JSON.parse(opt('--own', '{}')), ownKey = JSON.parse(opt('--key', '{}')), engines = opt('--engines', 'essentia,own').split(',') as ('essentia' | 'own')[];

const idName = (id: string) => NOTE_NAMES[parseInt(id)] + (id.endsWith('m') ? 'm' : '');

const E = await nodeEssentia();
const rows = fs.readFileSync(labels, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim()));
if (rows[0]?.[0] === 'file') rows.shift();
const sums: Record<string, { n: number; key: number; fam: number; mirex: number; rec: number; prec: number; cn: number; bn: number; bok: number; bmet?: number; whole?: number }> = { essentia: { n: 0, key: 0, fam: 0, mirex: 0, rec: 0, prec: 0, cn: 0, bn: 0, bok: 0 }, own: { n: 0, key: 0, fam: 0, mirex: 0, rec: 0, prec: 0, cn: 0, bn: 0, bok: 0 } };

for (const [file, title, keyText, chordText, start, bpmText, endText] of rows) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) { console.log(`SKIPPED ${file} (not found in ${root})`); continue; }
  const truthKey = keyText ? parseKey(keyText) : null;
  const truthBpm = bpmText ? Number(bpmText) : null;
  const truthChords = new Set((chordText ?? '').split(/\s+/).filter(Boolean).map(triadId).filter((x): x is string => !!x));
  // The whole recording (up to 4 min) is analysed in 40 s windows, because Spark shows chords for the entire song.
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', String(endText ? Math.min(240, Number(endText) - Number(start || 0)) : 240), '-i', full, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const inter = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const lAll = new Float32Array(inter.length / 2), rAll = new Float32Array(inter.length / 2);
  for (let i = 0; i < lAll.length; i++) { lAll[i] = inter[2 * i]; rAll[i] = inter[2 * i + 1]; }
  const WIN = 40 * SR, windows: [number, number][] = [];
  for (let a = 0; a < lAll.length; a += WIN) { const b = Math.min(lAll.length, a + WIN); if (b - a >= 8 * SR || a === 0) windows.push([a, b]); }
  console.log(`\n${title}   truth: ${keyText || 'key unknown'}; chords: ${[...truthChords].map(idName).join(' ') || 'unknown'}; BPM ${truthBpm ?? 'unknown'}`);
  for (const chroma of engines) {
    const share = new Map<string, number>();
    let totalSec = 0, first: ReturnType<typeof analyse> | null = null;
    const chromaSum = new Array(12).fill(0);
    for (const [wa, wb] of windows) {
      const left = lAll.subarray(wa, wb), right = rAll.subarray(wa, wb);
      const inp = { left, right, sampleRate: SR, fileName: file, fileDurationSeconds: lAll.length / SR, fileSampleRate: null, fileChannels: 2, regionStart: Number(start || 0) + wa / SR };
      // 'own' is the shipped MCore end to end (chroma, key, tempo, loudness); 'essentia' is the reference pipeline (oracle).
      const r = chroma === 'own' ? engineAnalyse(inp, () => {}, { ownChroma, key: ownKey }) : analyse(E, inp, () => {}, { chroma });
      first ??= r; totalSec += r.region.seconds;
      r.chroma.forEach((v, k) => (chromaSum[k] += v * r.region.seconds));
      for (const sp of r.chords.spans) if (sp.chord !== 'N') { const id = triadId(sp.chord)!; share.set(id, (share.get(id) ?? 0) + (sp.end - sp.start)); }
    }
    const r = first!;
    for (const [k, v] of share) share.set(k, v / totalSec);
    // The truth is a property of the whole song, so the key is taken from the chroma of every window together (the first window may be a free intro).
    const songKey = rankKeys(chromaSum, undefined, chroma === 'own' ? { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, ...ownKey } : DEFAULT_KEY_OPTIONS)[0].id;
    const top = r.key.candidates[0], guess = songKey, firstGuess = { tonic: top.tonic, mode: top.mode };
    const found = new Set([...share].filter(([, v]) => v >= minShare).map(([k]) => k));
    const keyOk = truthKey ? guess.tonic === truthKey.tonic && guess.mode === truthKey.mode : null;
    // The shipped engine's own answer for the whole region in one go (bass, leading tone, harmonic function and all), as the app gives it.
    let wholeNote = '';
    if (chroma === 'own' && truthKey) {
      const w = engineAnalyse({ left: lAll, right: rAll, sampleRate: SR, fileName: file, fileDurationSeconds: lAll.length / SR, fileSampleRate: null, fileChannels: 2, regionStart: Number(start || 0) }, () => {}, { ownChroma, key: ownKey, maxSeconds: 240 }).key.candidates[0];
      const ok = w.tonic === truthKey.tonic && w.mode === truthKey.mode;
      sums.own.whole = (sums.own.whole ?? 0) + +ok; wholeNote = `   whole-region engine: ${w.key} ${ok ? 'OK' : 'WRONG'}`;
    }
    const hit = [...found].filter((c) => truthChords.has(c)), missed = [...truthChords].filter((c) => !found.has(c)), extra = [...found].filter((c) => !truthChords.has(c));
    const rec = hit.length / (truthChords.size || 1), prec = found.size ? hit.length / found.size : 0;
    const s = sums[chroma];
    if (truthKey) { s.n++; s.key += +keyOk!; s.fam += +r.key.family.keys.includes(label(truthKey)); s.mirex += mirexScore(truthKey, guess); }
    if (truthChords.size) { s.rec += rec; s.prec += prec; s.cn++; }
    let bpmNote = `BPM ${r.tempo.bpm?.toFixed(1) ?? '-'} (${Math.round(100 * r.tempo.confidence)}%)`;
    if (truthBpm && r.tempo.bpm) { const ratio = r.tempo.bpm / truthBpm; const err = Math.abs(ratio - 1) * 100; const level = [0.5, 2, 3, 1 / 3].find((m) => Math.abs(ratio / m - 1) < 0.02); bpmNote += err < 2 ? `  = ${truthBpm} OK (${err.toFixed(1)}% off)` : level ? `  = ${truthBpm} x ${level < 1 ? '1/' + Math.round(1 / level) : level} (another metrical level)` : `  WRONG vs ${truthBpm} (${err.toFixed(0)}% off)`; s.bn++; s.bok += +(err < 2); s.bmet = (s.bmet ?? 0) + +(err < 2 || !!level); }
    console.log(`  ${chroma.padEnd(8)} key ${label(guess).padEnd(10)} ${keyOk === null ? '' : keyOk ? 'OK   ' : 'WRONG'} (first 40 s: ${label(firstGuess)} ${Math.round(100 * r.key.confidence)}% sure, notes ${Math.round(100 * r.key.family.confidence)}%)${truthChords.size ? `   chords: recall ${(100 * rec).toFixed(0)}%  precision ${(100 * prec).toFixed(0)}%  missed [${missed.map(idName).join(' ')}] extra [${extra.map(idName).join(' ')}]` : `   chords found: ${[...found].map(idName).join(' ')}`}   ${bpmNote}   [${totalSec.toFixed(0)} s analysed]${wholeNote}`);
  }
}
console.log('\nSummary (chord vocabulary = chords holding at least ' + (100 * minShare).toFixed(0) + '% of the time):');
for (const [k, s] of Object.entries(sums)) console.log(`  ${k.padEnd(8)} key exact ${s.key}/${s.n} (MIREX ${s.n ? (100 * s.mirex / s.n).toFixed(0) : '-'}%)   chords: recall ${s.cn ? (100 * s.rec / s.cn).toFixed(0) : '-'}% precision ${s.cn ? (100 * s.prec / s.cn).toFixed(0) : '-'}% (${s.cn} songs)   BPM within 2%: ${s.bok}/${s.bn}, any metrical level (x1/3..x3): ${s.bmet ?? 0}/${s.bn}${s.whole !== undefined ? `   whole-region engine key ${s.whole}/${s.n}` : ''}`);
