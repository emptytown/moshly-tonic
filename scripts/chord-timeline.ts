// Best triads over time for one file, per window, with the runner-ups. Needs ffmpeg.
//   pnpm tsx scripts/chord-timeline.ts <file> [--window 1.95] [--start 0] [--seconds 60]
import { execFileSync } from 'node:child_process';
import { meanChroma } from '../src/analysis/chroma';
import { extractChromaFeatures } from '../src/analysis/features';
import { extractChromaOwn } from '../src/engine/chroma';
import { NOTE_NAMES } from '../src/analysis/theory';
import { nodeEssentia } from '../tests/helpers/essentia-node';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^[\d.]+$/.test(a))!;
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const SR = 44100, win = Number(opt('--window', '1.95')), start = Number(opt('--start', '0')), secs = Math.min(60, Number(opt('--seconds', '60')));
const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(start), '-t', String(secs), '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const E = await nodeEssentia();

const tpl: { name: string; v: number[] }[] = [];
for (let r = 0; r < 12; r++) for (const [q, iv] of [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['sus4', [0, 5, 7]]] as const) { const v = new Array(12).fill(0); iv.forEach((i) => (v[(r + i) % 12] = 1)); tpl.push({ name: NOTE_NAMES[r] + q, v }); }
const cos = (a: ArrayLike<number>, b: number[]) => { let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += a[i] * b[i]; da += a[i] * a[i]; db += b[i] * b[i]; } return da && db ? n / Math.sqrt(da * db) : 0; };

for (const [name, f] of [['essentia', extractChromaFeatures(E, mono, SR)], ['own', extractChromaOwn(mono, SR)]] as const) {
  console.log(`\n${name}: best chords per ${win} s window (cosine with major / minor / 7 / sus4 templates)`);
  const per = Math.max(1, Math.round(win / f.frameSeconds));
  const line: string[] = [];
  for (let i = 0, t = 0; i < f.chroma.length; i += per, t += win) {
    const c = meanChroma(f.chroma, f.energy, i, i + per);
    const top = tpl.map((x) => [x.name, cos(c, x.v)] as const).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const notes = Array.from(c).map((v, j) => [v, j] as const).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, j]) => NOTE_NAMES[j]).join(' ');
    console.log(`${(start + t).toFixed(1).padStart(5)}s  ${top.map(([n, s]) => `${n} ${s.toFixed(2)}`).join('  ').padEnd(34)} notes: ${notes}`);
    line.push(top[0][0]);
  }
  console.log('best:', line.join(' '));
}
