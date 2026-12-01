// Fit the viability model (src/mcore/bridges/tonic/viability.ts) on selections of real songs with known keys, and check its calibration
// leaving one song out at a time. Features once per file, every selection answered from its frames (as the app does).
//   tsx scripts/eval/fit-viability.ts --root /folder/with/real/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { regionKey, viabilityOf } from '../../src/mcore/bridges/tonic/viability';
import { label, parseKey } from './score';

const args = process.argv.slice(2), root = path.resolve(args[args.indexOf('--root') + 1] ?? '.');
const SR = 44100, LENGTHS = [3, 5, 8, 12, 20, 30, 45, 60];
const ENH: Record<string, string> = { 'D♭': 'C♯', 'G♭': 'F♯', 'A♭': 'G♯', 'E♭': 'D♯', 'B♭': 'A♯' };
const norm = (k: string) => k.replace(/^(\S+)/, (t) => ENH[t] ?? t);

interface Pt { song: string; len: number; conf: number; exact: boolean }
const pts: Pt[] = [];
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim()));
// Moonlight's key changes: its truth over time comes from the aligned score.
const moon = fs.readFileSync('scripts/eval/truth/moonlight-1-chords.csv', 'utf8').split('\n').filter((l) => /^\d/.test(l)).map((l) => l.split(','));
for (const [file, title, keyText, , start, , endText] of rows) {
  if (!keyText || !fs.existsSync(path.join(root, file))) continue;
  const s0 = Number(start || 0), dur = endText ? Number(endText) - s0 : 240;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(s0), '-t', String(dur), '-i', path.join(root, file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const f = extractChromaOwn(mono, SR), total = mono.length / SR;
  const truthAt = (t: number) => (file.startsWith('beethoven-moonlight') ? moon.find((r) => t + s0 >= +r[0] && t + s0 < +r[1])?.[2] ?? null : label(parseKey(keyText)!));
  for (const len of LENGTHS) for (let a = 0; a + len <= total; a += Math.max(5, len / 2)) {
    const truth = truthAt(a + len / 2); if (!truth) continue;
    const k = regionKey(f, a, a + len);
    pts.push({ song: title, len, conf: k.confidence, exact: norm(k.candidates[0].key) === norm(truth) });
  }
  process.stderr.write(`${title}: ${pts.filter((p) => p.song === title).length} selections\n`);
}

// Logistic regression on [1, logit(conf), log2(len/20)], gradient descent with a small L2 penalty.
const logit = (p: number) => { const q = Math.min(1 - 1e-4, Math.max(1e-4, p)); return Math.log(q / (1 - q)); };
const X = (p: Pt) => [1, logit(p.conf), Math.log2(p.len / 20)];
function fit(data: Pt[]) {
  let w = [0, 1, 0.5];
  for (let it = 0; it < 4000; it++) {
    const g = [0, 0, 0];
    for (const p of data) { const x = X(p), z = w[0] * x[0] + w[1] * x[1] + w[2] * x[2], e = 1 / (1 + Math.exp(-z)) - +p.exact; for (let j = 0; j < 3; j++) g[j] += e * x[j]; }
    w = w.map((v, j) => v - 0.5 * (g[j] / data.length + 1e-3 * (j ? v : 0)));
  }
  return { a: w[0], b: w[1], c: w[2] };
}
const songs = [...new Set(pts.map((p) => p.song))];
const held: { p: Pt; v: number }[] = [];
for (const s of songs) { const c = fit(pts.filter((p) => p.song !== s)); for (const p of pts.filter((q) => q.song === s)) held.push({ p, v: viabilityOf(p.conf, p.len, c) }); }
const brier = (xs: { y: boolean; q: number }[]) => xs.reduce((a, x) => a + (x.q - +x.y) ** 2, 0) / xs.length;
console.log(`\n${pts.length} selections from ${songs.length} songs (overlapping selections are not independent)`);
console.log(`Brier, leave-one-song-out: raw confidence ${brier(held.map((h) => ({ y: h.p.exact, q: h.p.conf }))).toFixed(3)} -> viability ${brier(held.map((h) => ({ y: h.p.exact, q: h.v }))).toFixed(3)}`);
console.log('\nBy length     n   right   confidence   viability (held out)');
for (const len of LENGTHS) {
  const s = held.filter((h) => h.p.len === len), m = (f: (h: (typeof s)[number]) => number) => (100 * s.reduce((a, h) => a + f(h), 0)) / s.length;
  console.log(`  ${String(len).padStart(3)} s  ${String(s.length).padStart(4)}   ${m((h) => +h.p.exact).toFixed(0).padStart(4)}%       ${m((h) => h.p.conf).toFixed(0).padStart(4)}%        ${m((h) => h.v).toFixed(0).padStart(4)}%`);
}
console.log('\nBy predicted viability   n   right');
for (const [lo, hi] of [[0, 0.3], [0.3, 0.5], [0.5, 0.7], [0.7, 0.85], [0.85, 1.01]]) {
  const s = held.filter((h) => h.v >= lo && h.v < hi);
  if (s.length) console.log(`  ${(100 * lo).toFixed(0).padStart(3)}-${Math.min(100, 100 * hi).toFixed(0).padStart(3)} %   ${String(s.length).padStart(4)}   ${((100 * s.filter((h) => h.p.exact).length) / s.length).toFixed(0)}%   (mean predicted ${((100 * s.reduce((a, h) => a + h.v, 0)) / s.length).toFixed(0)}%)`);
}
const c = fit(pts);
console.log(`\nFitted on all: VIABILITY = { a: ${c.a.toFixed(3)}, b: ${c.b.toFixed(3)}, c: ${c.c.toFixed(3)} }`);
