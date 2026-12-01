// Does the key-over-time path invent modulations? Runs it on the whole of each real song (none of them is known to modulate)
// and on synthetic pieces that do modulate (two synthetic clips in different keys, joined).
//   tsx scripts/eval/key-path-check.ts --root /folder/with/real/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OWN_KEY_OPTIONS } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { keyPath } from '../../src/mcore/core/key';
import { windowChromas } from '../../src/mcore/core/pitch';
import { NOTE_NAMES } from '../../src/mcore/core/theory';
import { corpus, makeClip, SR } from './synth';

const root = path.resolve(process.argv[process.argv.indexOf('--root') + 1] ?? '.');
const sections = (x: Float32Array) => { const f = extractChromaOwn(x, SR), win = Math.max(1, Math.round(5 / f.frameSeconds)); return keyPath(windowChromas(f.chroma, f.energy, win), win * f.frameSeconds, windowChromas(f.bass, f.energy, win), OWN_KEY_OPTIONS); };
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(','));
let quiet = 0, n = 0;
for (const [file, title, key, , start] of rows) {
  const full = path.join(root, file); if (!fs.existsSync(full)) continue;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '240', '-i', full, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const s = sections(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
  n++; quiet += +(s.length === 1);
  console.log(`${title.slice(0, 34).padEnd(35)} truth ${key.padEnd(9)} ${s.map((x) => `${x.key} ${x.start.toFixed(0)}-${x.end.toFixed(0)}s`).join(' | ')}`);
}
console.log(`real songs with a single key section: ${quiet}/${n}`);
const specs = corpus(1, 30, 77); let found = 0, m = 0, errSum = 0;
for (let i = 0; i + 1 < specs.length; i += 2) {
  const a = specs[i], b = specs[(i + 7) % specs.length];
  if (a.key.tonic === b.key.tonic && a.key.mode === b.key.mode) continue;
  const x = new Float32Array(SR * 60); x.set(makeClip(a)); x.set(makeClip(b), SR * 30);
  const s = sections(x); m++;
  const fam = (x: { tonic: number; mode: string }, k: typeof a.key) => (x.tonic === k.tonic && x.mode === k.mode) || (x.tonic === (k.mode === 'minor' ? (k.tonic + 3) % 12 : (k.tonic + 9) % 12) && x.mode !== k.mode);
  const ok = s.length === 2 && fam(s[0], a.key) && fam(s[1], b.key);
  if (ok) { found++; errSum += Math.abs(s[1].start - 30); }
  else console.log(`  synthetic ${NOTE_NAMES[a.key.tonic]} ${a.key.mode} -> ${NOTE_NAMES[b.key.tonic]} ${b.key.mode}: ${s.map((x) => `${x.key} ${x.start.toFixed(0)}-${x.end.toFixed(0)}`).join(' | ')}`);
}
console.log(`synthetic modulations found (both keys right up to their relative): ${found}/${m}, mean boundary error ${(errSum / Math.max(1, found)).toFixed(1)} s`);
