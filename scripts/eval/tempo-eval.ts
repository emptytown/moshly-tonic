// Own tempo vs the truth (and vs the reference extractor as an oracle) on: synthetic songs with a known tempo, click tracks, and the real songs.
//   tsx scripts/eval/tempo-eval.ts --root /folder/with/real/audio [--own '{json options}'] [--no-oracle]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { estimateTempo } from '../../src/mcore/core/tempo';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { corpus, makeClip, SR } from './synth';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(opt('--root', '.')), ownOpts = JSON.parse(opt('--own', '{}')), oracle = !args.includes('--no-oracle');
const E = oracle ? await nodeEssentia() : null;
const ref = (x: Float32Array) => { if (!E) return null; const v = E.arrayToVector(x); try { const r = E.RhythmExtractor2013(v, 208, 'multifeature', 40); const b = r.bpm; r.ticks?.delete?.(); r.estimates?.delete?.(); r.bpmIntervals?.delete?.(); return b > 0 ? b : null; } finally { v.delete?.(); } };
const ok = (g: number | null, t: number, tol = 0.02) => g !== null && Math.abs(g - t) / t <= tol;
const okOct = (g: number | null, t: number) => g !== null && [0.5, 1, 2, 1 / 3, 3, 2 / 3, 1.5].some((m) => Math.abs(g - t * m) / (t * m) <= 0.02);

const items: { set: string; name: string; truth: number | null; x: Float32Array }[] = [];
for (const s of corpus(1, 20, 5)) items.push({ set: 'synthetic songs', name: `${s.key.tonic}${s.key.mode} ${s.timbre}`, truth: s.bpm, x: makeClip(s) });
for (const bpm of [60, 75, 90, 100, 120, 128, 140, 160, 174]) {
  const x = new Float32Array(SR * 20); const step = (60 / bpm) * SR;
  for (let t = 0; t < x.length; t += step) for (let i = 0; i < 400 && t + i < x.length; i++) x[Math.round(t) + i] += 0.6 * Math.sin((2 * Math.PI * 1000 * i) / SR) * Math.exp(-i / 80);
  items.push({ set: 'click tracks', name: `${bpm} BPM clicks`, truth: bpm, x });
}
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim()));
if (rows[0]?.[0] === 'file') rows.shift();
for (const [file, title, , , start, bpmText] of rows) {
  const full = path.join(root, file); if (!fs.existsSync(full)) continue;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '60', '-i', full, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  items.push({ set: 'real songs', name: title, truth: bpmText ? Number(bpmText) : null, x: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) });
}

const sums: Record<string, { n: number; own: number; ownOct: number; ref: number; refOct: number; agree: number; m: number }> = {};
for (const it of items) {
  const t0 = Date.now(), r = estimateTempo(it.x, SR, ownOpts), ms = Date.now() - t0, g = r.bpm, e = ref(it.x);
  const s = (sums[it.set] ??= { n: 0, own: 0, ownOct: 0, ref: 0, refOct: 0, agree: 0, m: 0 });
  if (it.truth) { s.n++; s.own += +ok(g, it.truth); s.ownOct += +okOct(g, it.truth); s.ref += +ok(e, it.truth); s.refOct += +okOct(e, it.truth); }
  if (e !== null && g !== null) { s.m++; s.agree += +ok(g, e); }
  if (it.set !== 'synthetic songs' || (it.truth && !ok(g, it.truth))) console.log(`${it.set.padEnd(16)} ${it.name.slice(0, 34).padEnd(35)} truth ${it.truth ?? '-'}`.padEnd(64) + `own ${g?.toFixed(1) ?? 'none'} (${Math.round(100 * r.confidence)}%)`.padEnd(18) + `ref ${e?.toFixed(1) ?? '-'}`.padEnd(12) + `${ms} ms`);
}
console.log('\nset               within 2 %: own   ref    octave-tolerant: own   ref    own agrees with ref (2 %)');
for (const [k, s] of Object.entries(sums)) console.log(`${k.padEnd(18)}${`${s.own}/${s.n}`.padStart(14)}${`${s.ref}/${s.n}`.padStart(7)}${`${s.ownOct}/${s.n}`.padStart(22)}${`${s.refOct}/${s.n}`.padStart(6)}${`${s.agree}/${s.m}`.padStart(16)}`);
