// Fit the key-confidence model (logistic regression on margin, strength, agreement) on the synthetic corpus,
// check it with 4-fold cross-validation grouped by key, print a reliability table, and write MCore core, calibration.
//   pnpm eval:calibrate [--per 8] [--seconds 20] [--engine own|essentia] [--no-write]   (own is the shipped engine; essentia only to compare)
import fs from 'node:fs';
import path from 'node:path';
import { meanChroma, windowChromas } from '@emptytown/mcore/core';
import type { ChromaFeatures } from '../oracle/features';
import { DEFAULT_KEY_OPTIONS, estimateKey } from '@emptytown/mcore/core';
import { OWN_KEY_OPTIONS } from '@emptytown/mcore/music';
import { confidenceOf, type Calibration } from '@emptytown/mcore/core';
import { relativeOf } from '@emptytown/mcore/core';
import { runPool } from './pool';
import { corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const per = Number(opt('--per', '8')), seconds = Number(opt('--seconds', '20')), engine = opt('--engine', 'own') as 'own' | 'essentia';
const KEY_OPTS = engine === 'own' ? OWN_KEY_OPTIONS : DEFAULT_KEY_OPTIONS;
const specs = corpus(per, seconds);
const file = path.resolve(`scripts/eval/.cache/calib-feat-${engine}-${per}x${seconds}.json`);
let feats: ChromaFeatures[];
if (fs.existsSync(file) && !args.includes('--fresh')) feats = JSON.parse(fs.readFileSync(file, 'utf8'));
else {
  const t0 = Date.now();
  const res = await runPool<ChromaFeatures>('features', specs, engine === 'own' ? { engine: 'own' } : {});
  feats = res.map((r) => ({ ...r, chroma: r.chroma.map((x) => Array.from(x, (v) => +v.toFixed(4))), bass: r.bass.map((x) => Array.from(x, (v) => +v.toFixed(4))) })) as unknown as ChromaFeatures[];
  fs.writeFileSync(file, JSON.stringify(feats)); console.log(`extracted ${specs.length} clips in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

interface Row { x: [number, number, number]; y: number; group: number; fx: [number, number, number]; fy: number }
const rows: Row[] = feats.map((f, i) => {
  const w = f.energy, win = Math.max(1, Math.round(5 / f.frameSeconds));
  const r = estimateKey(meanChroma(f.chroma, w), 5, { bass: meanChroma(f.bass, w), windows: windowChromas(f.chroma, w, win), bassWindows: windowChromas(f.bass, w, win) }, KEY_OPTS);
  const s = specs[i];
  const ok = r.candidates[0].tonic === s.key.tonic && r.candidates[0].mode === s.key.mode;
  const top = r.candidates[0], rel = relativeOf({ tonic: top.tonic, mode: top.mode });
  const inFam = ok || (s.key.tonic === rel.tonic && s.key.mode === rel.mode);
  const strength = Math.max(0, top.correlation), agr = r.agreement ?? 0.5;
  return { x: [r.margin, strength, agr], y: ok ? 1 : 0, fx: [r.family.margin, strength, agr], fy: inFam ? 1 : 0, group: s.key.tonic * 2 + (s.key.mode === 'major' ? 0 : 1) };
});

type Model = 'exact' | 'family';
const X = (r: Row, m: Model) => (m === 'exact' ? r.x : r.fx);
const Y = (r: Row, m: Model) => (m === 'exact' ? r.y : r.fy);
/**
 * "No information" anchors: a flat or near-flat profile (no margin, no strength, few agreeing windows). There the answer is a
 * guess: 1 in 24 for the exact key, 2 in 24 for the family. The synthetic corpus never produces such clips, so without
 * anchors the model has nothing to say about the bottom of the scale.
 */
const ANCHORS: Row[] = Array.from({ length: 24 }, (_, i) => ({ x: [0.004 * (i % 3), 0.05 * (i % 2), 0.15 + 0.1 * (i % 4)], y: i === 0 ? 1 : 0, fx: [0.004 * (i % 3), 0.05 * (i % 2), 0.15 + 0.1 * (i % 4)], fy: i < 2 ? 1 : 0, group: -1 }));
function fit(data: Row[], m: Model): Calibration {
  data = [...data, ...ANCHORS];
  const mu = [0, 1, 2].map((j) => data.reduce((a, r) => a + X(r, m)[j], 0) / data.length);
  const sd = [0, 1, 2].map((j) => Math.sqrt(data.reduce((a, r) => a + (X(r, m)[j] - mu[j]) ** 2, 0) / data.length) || 1);
  let b = 0; const w = [0, 0, 0];
  for (let it = 0; it < 6000; it++) {
    let gb = 0; const gw = [0, 0, 0];
    for (const r of data) {
      const z = b + [0, 1, 2].reduce((a, j) => a + w[j] * (X(r, m)[j] - mu[j]) / sd[j], 0);
      const e = 1 / (1 + Math.exp(-z)) - Y(r, m);
      gb += e; for (let j = 0; j < 3; j++) gw[j] += e * (X(r, m)[j] - mu[j]) / sd[j];
    }
    // Weights are projected to >= 0: more margin, strength or agreement must never lower the confidence.
    b -= (0.5 * gb) / data.length; for (let j = 0; j < 3; j++) w[j] = Math.max(0, w[j] - 0.5 * (gw[j] / data.length + 0.01 * w[j]));
  }
  const coef = w.map((v, j) => v / sd[j]);
  return { bias: b - w.reduce((a, v, j) => a + (v * mu[j]) / sd[j], 0), margin: coef[0], strength: coef[1], agreement: coef[2] };
}
const predict = (c: Calibration, r: Row, m: Model) => confidenceOf({ margin: X(r, m)[0], strength: X(r, m)[1], agreement: X(r, m)[2] }, c);

const brier = (xs: { p: number; y: number }[]) => xs.reduce((a, r) => a + (r.p - r.y) ** 2, 0) / xs.length;
const finals: Record<string, Calibration> = {};
for (const m of ['exact', 'family'] as Model[]) {
  const cv: { p: number; y: number }[] = [];
  for (let fold = 0; fold < 4; fold++) {
    const train = rows.filter((r) => r.group % 4 !== fold), test = rows.filter((r) => r.group % 4 === fold);
    const c = fit(train, m); test.forEach((r) => cv.push({ p: predict(c, r, m), y: Y(r, m) }));
  }
  const acc = rows.reduce((a, r) => a + Y(r, m), 0) / rows.length;
  console.log(`\n=== ${m.toUpperCase()} (${m === 'exact' ? 'the key is exactly the top candidate' : 'the key is the top candidate or its relative'}) ===`);
  console.log(`clips ${rows.length}   right ${(100 * acc).toFixed(1)}%   mean confidence (cross-validated) ${(100 * cv.reduce((a, r) => a + r.p, 0) / cv.length).toFixed(1)}%   Brier ${brier(cv).toFixed(3)} (base rate alone: ${(acc * (1 - acc)).toFixed(3)})`);
  console.log('confidence bin   clips   actually right   mean confidence');
  for (const [lo, hi] of [[0, 0.5], [0.5, 0.7], [0.7, 0.85], [0.85, 0.93], [0.93, 1.01]]) {
    const b = cv.filter((r) => r.p >= lo && r.p < hi);
    if (b.length) console.log(`${(lo * 100).toFixed(0).padStart(3)}-${Math.min(100, hi * 100).toFixed(0).padEnd(4)}%      ${String(b.length).padStart(4)}       ${(100 * b.reduce((a, r) => a + r.y, 0) / b.length).toFixed(0).padStart(4)}%           ${(100 * b.reduce((a, r) => a + r.p, 0) / b.length).toFixed(0).padStart(4)}%`);
  }
  finals[m] = fit(rows, m);
  console.log('fitted on all clips:', JSON.stringify(Object.fromEntries(Object.entries(finals[m]).map(([k, v]) => [k, +v.toFixed(3)]))));
}
if (!args.includes('--no-write')) {
  // MCore's source is emptytown/moshly-modules; the constants are written there, then released (MCORE_SRC, default ../moshly-modules).
  const p = path.resolve(process.env.MCORE_SRC ?? '../moshly-modules/modules/MCore', 'core/calibration.ts');
  let s = fs.readFileSync(p, 'utf8');
  const line = (name: string, c: Calibration) => `export const ${name}: Calibration = { bias: ${c.bias.toFixed(3)}, margin: ${c.margin.toFixed(3)}, strength: ${c.strength.toFixed(3)}, agreement: ${c.agreement.toFixed(3)} };`;
  s = s.replace(/export const CALIBRATION: Calibration = \{[^}]*\};/, line('CALIBRATION', finals.exact)).replace(/export const FAMILY_CALIBRATION: Calibration = \{[^}]*\};/, line('FAMILY_CALIBRATION', finals.family));
  fs.writeFileSync(p, s);
  console.log(`\nwrote ${p}: release a new MCore version, then raise it here`);
}
