// Key over time against scores aligned to recordings (scripts/eval/truth/*): share of the time the key path names the annotated key.
//   tsx scripts/eval/key-sections.ts --root /folder/with/real/audio ['{"regionSeconds":0}']
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OWN_KEY_OPTIONS } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { keyPath } from '../../src/mcore/core/key';
import { windowChromas } from '../../src/mcore/core/pitch';

const args = process.argv.slice(2), root = path.resolve(args[args.indexOf('--root') + 1]);
const p = JSON.parse(args.find((a) => a.startsWith('{')) ?? '{}');
const ENH: Record<string, string> = { 'D♭': 'C♯', 'G♭': 'F♯', 'A♭': 'G♯', 'E♭': 'D♯', 'B♭': 'A♯' };
const norm = (k: string) => k.replace(/^(\S+)/, (t) => ENH[t] ?? t);
const truths: { file: string; at: (t: number) => string | null }[] = [
  { file: 'beethoven-moonlight-1.wav', at: (() => { const rows = fs.readFileSync('scripts/eval/truth/moonlight-1-chords.csv', 'utf8').split('\n').filter((l) => /^\d/.test(l)).map((l) => l.split(',')); return (t: number) => rows.find((r) => t >= +r[0] && t < +r[1])?.[2] ?? null; })() },
  { file: 'debussy-clair-de-lune.wav', at: (t: number) => (t < 281 ? 'D♭ major' : null) },
];
let tot = 0, ok = 0;
for (const tr of truths) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(root, tr.file), '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const f = extractChromaOwn(x, 44100), win = Math.max(1, Math.round(5 / f.frameSeconds));
  const s = keyPath(windowChromas(f.chroma, f.energy, win), win * f.frameSeconds, windowChromas(f.bass, f.energy, win), OWN_KEY_OPTIONS, p);
  let n = 0, k = 0;
  for (let t = 0; t < x.length / 44100; t += 0.5) { const truth = tr.at(t); if (!truth) continue; n++; const e = s.find((y) => t >= y.start && t < y.end); if (e && norm(e.key) === norm(truth)) k++; }
  tot += n; ok += k;
  console.log(`${tr.file.padEnd(28)} ${(100 * k / n).toFixed(0)}%   ${s.map((y) => `${y.key} ${y.start.toFixed(0)}-${y.end.toFixed(0)}`).join(' → ')}`);
}
console.log(`key path right ${(100 * ok / tot).toFixed(0)}% of the annotated time`);
