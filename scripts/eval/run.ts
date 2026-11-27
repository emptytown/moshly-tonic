// Key-detection accuracy on a labelled set. Usage:
//   pnpm eval -- path/to/labels.csv [--root path/to/audio] [--seconds 60]
// CSV columns: file,key   (header optional; e.g. "song.mp3,A minor"). Audio is never stored in this repo.
// Decoding uses ffmpeg (must be on PATH), so MP3/FLAC/OGG/WAV all work.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { analyse } from '../../src/analysis/pipeline';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { label, mirexScore, parseKey } from './score';

const args = process.argv.slice(2).filter((a) => a !== '--');
const csv = args.find((a) => !a.startsWith('--'));
const opt = (name: string, d: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : d; };
if (!csv) { console.error('usage: pnpm eval -- labels.csv [--root dir] [--seconds 60]'); process.exit(2); }
const root = path.resolve(opt('--root', path.dirname(csv)));
const seconds = Math.min(60, Number(opt('--seconds', '60')));
const SR = 44100;

const E = await nodeEssentia();
const rows = fs.readFileSync(csv, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => { const i = l.lastIndexOf(','); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] as const; })
  .filter(([f, k]) => !(f.toLowerCase() === 'file' && k.toLowerCase() === 'key'));

let n = 0, exact = 0, top3 = 0, mirex = 0, ambiguous = 0, skipped = 0;
console.log('file'.padEnd(40), 'truth'.padEnd(12), 'guess'.padEnd(12), 'verdict'.padEnd(10), 'score');
for (const [file, keyText] of rows) {
  const truth = parseKey(keyText);
  const full = path.resolve(root, file);
  if (!truth || !fs.existsSync(full)) { console.log(file.padEnd(40), 'SKIPPED', !truth ? `(cannot parse key "${keyText}")` : '(file not found)'); skipped++; continue; }
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', full, '-t', String(seconds), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const r = analyse(E, { left: mono, right: mono, sampleRate: SR, fileName: file, fileDurationSeconds: mono.length / SR, fileSampleRate: null, fileChannels: 1, regionStart: 0 });
  const guess = { tonic: r.key.candidates[0].tonic, mode: r.key.candidates[0].mode };
  const s = mirexScore(truth, guess);
  n++; mirex += s; if (s === 1) exact++; if (r.key.verdict === 'ambiguous') ambiguous++;
  if (r.key.candidates.slice(0, 3).some((c) => c.tonic === truth.tonic && c.mode === truth.mode)) top3++;
  console.log(file.slice(0, 39).padEnd(40), label(truth).padEnd(12), label(guess).padEnd(12), r.key.verdict.padEnd(10), s.toFixed(1));
}
if (n === 0) { console.error('\nNo usable rows.'); process.exit(1); }
const p = (x: number) => ((100 * x) / n).toFixed(1) + '%';
console.log(`\nFiles scored: ${n}  (skipped ${skipped})`);
console.log(`Exact match      : ${p(exact)}  (${exact}/${n})`);
console.log(`Truth in top 3   : ${p(top3)}  (${top3}/${n})`);
console.log(`MIREX weighted   : ${p(mirex)}`);
console.log(`Flagged ambiguous: ${p(ambiguous)}  (${ambiguous}/${n})`);
