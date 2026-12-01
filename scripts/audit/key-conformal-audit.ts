/** Audit of key.ts profiles/rotation, conformal.ts coverage, calibration.ts cap, chords.ts Viterbi (brute force MAP), function.ts scale. */
import { rankKeys } from '../../src/mcore/core/key';
import { conformalQuantile, predictionSet } from '../../src/mcore/core/conformal';
import { marginCap, confidenceOf, CALIBRATION } from '../../src/mcore/core/calibration';
import { estimateChordsInKey } from '../../src/mcore/core/chords';
import { functionScore, FUNCTION_LAMBDA, type Step } from '../../src/mcore/core/function';
import { NOTE_NAMES } from '../../src/mcore/core/theory';
let seed = 5; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
// ---- 1. profile numbers / rotation direction
const KKmaj = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]; // Krumhansl & Kessler 1982, Table
const rot = (p: number[], by: number) => p.map((_, i) => p[(i - by + 12) % 12]);
for (const t of [0, 2, 7, 9]) { const r = rankKeys(rot(KKmaj, t), undefined, { profiles: ['krumhansl'], bassWeight: 0, compress: 1 })[0]; console.log(`KK major profile rotated to tonic ${NOTE_NAMES[t]} -> top key`, NOTE_NAMES[r.id.tonic], r.id.mode, 'r=', r.r.toFixed(3)); }
// ---- 2. softmax temperature: share between two keys whose correlations differ by d
for (const d of [0.01, 0.05, 0.1, 0.2]) console.log(`softmax T=0.1: delta r=${d} -> odds ${Math.exp(d / 0.1).toFixed(2)}:1`);
// ---- 3. split conformal coverage on exchangeable data
function cov(n: number, alpha: number, reps: number, dist: () => number) {
  let hit = 0; for (let r = 0; r < reps; r++) { const sc = Array.from({ length: n }, dist), q = conformalQuantile(sc, alpha); if (dist() <= q) hit++; } return hit / reps;
}
const mixed = () => (rnd() < 0.6 ? 0 : -Math.log(1 - rnd()) * 0.1); // 60 % atom at zero (top key correct), exponential tail
console.log('\nconformal coverage (target >= 0.90, and <= 0.90 + 1/(n+1) for continuous scores), 20000 reps:');
for (const n of [9, 19, 49, 99, 499]) console.log(`  n=${n}: continuous ${cov(n, 0.1, 20000, () => rnd()).toFixed(4)}  upper bound ${(0.9 + 1 / (n + 1)).toFixed(4)} | atom@0 mixture ${cov(n, 0.1, 20000, mixed).toFixed(4)} | k=ceil((n+1)*0.9)=${Math.ceil((n + 1) * 0.9)} ${Math.ceil((n + 1) * 0.9) > n ? '-> Infinity (all keys)' : ''}`);
// naive quantile (k=ceil(n*0.9)) for contrast
const naive = (sc: number[], a: number) => [...sc].sort((x, y) => x - y)[Math.ceil(sc.length * (1 - a)) - 1];
{ let hit = 0; for (let r = 0; r < 20000; r++) { const sc = Array.from({ length: 10 }, () => rnd()); if (rnd() <= naive(sc, 0.1)) hit++; } console.log('  naive ceil(n(1-a)) at n=10: coverage', (hit / 20000).toFixed(4), '(under-covers; engine uses the (n+1) form)'); }
// set-membership equivalence: key in set iff top - r_key <= q
{ let bad = 0; for (let t = 0; t < 2000; t++) { const ranked = Array.from({ length: 24 }, () => ({ r: rnd() * 2 - 1 })).sort((a, b) => b.r - a.r); const q = rnd() * 0.5; const set = predictionSet(ranked, q); ranked.forEach((x, i) => { if ((set.includes(x)) !== (i === 0 || ranked[0].r - x.r <= q)) bad++; }); } console.log('predictionSet membership rule violations:', bad); }
// ---- 4. calibration margin cap
console.log('\nmarginCap(0, 0.075, 0.15, 0.3):', [0, 0.075, 0.15, 0.3].map((m) => marginCap(m).toFixed(3)).join(' '), '| confidence at margin 0.02, strength 0.8, agreement 1:', confidenceOf({ margin: 0.02, strength: 0.8, agreement: 1 }, CALIBRATION).toFixed(3));
// ---- 5. Viterbi vs brute force MAP on a tiny problem (3 states restricted is impossible: engine has 24 states) -> compare against a straightforward O(T S^2) DP reimplementation
function dpMap(frames: number[][], key: { tonic: number; mode: 'major' | 'minor' }, opt = { sharpness: 20, stay: 0.5, offKeyPenalty: 1 }) {
  // independent re-implementation: full O(S^2) transition matrix
  const tri = (r: number, m: boolean) => { const v = new Array(12).fill(0); v[r] = 1; v[(r + (m ? 3 : 4)) % 12] = 0.8; v[(r + 7) % 12] = 0.7; return v; };
  const cos = (a: number[], b: number[]) => { let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += a[i] * b[i]; da += a[i] ** 2; db += b[i] ** 2; } return da && db ? n / Math.sqrt(da * db) : 0; };
  const S = 24, st = Array.from({ length: S }, (_, j) => ({ r: j >> 1, m: (j & 1) === 1 }));
  const vocabSemis = key.mode === 'major' ? [[0, 0], [2, 1], [4, 1], [5, 0], [7, 0], [9, 1], [10, 0], [3, 0], [8, 0], [5, 1]] : [[0, 1], [3, 0], [5, 1], [7, 1], [7, 0], [8, 0], [10, 0], [2, 0], [5, 0]];
  const vocab = new Set(vocabSemis.map(([s, m]) => `${(key.tonic + s) % 12}${m ? 'm' : ''}`));
  const prior = st.map((s) => (vocab.has(`${s.r}${s.m ? 'm' : ''}`) ? 0 : -opt.offKeyPenalty));
  const em = frames.map((f) => st.map((s, j) => prior[j] + opt.sharpness * cos(f, tri(s.r, s.m))));
  const T = frames.length, lp = (i: number, j: number) => (i === j ? Math.log(opt.stay) : Math.log((1 - opt.stay) / (S - 1)));
  let sc = em[0].slice(); const bp: number[][] = [];
  for (let t = 1; t < T; t++) { const nx = new Array(S).fill(0), b = new Array(S).fill(0); for (let j = 0; j < S; j++) { let best = -Infinity, bi = 0; for (let i = 0; i < S; i++) { const v = sc[i] + lp(i, j); if (v > best) { best = v; bi = i; } } nx[j] = best + em[t][j]; b[j] = bi; } sc = nx; bp.push(b); }
  let s = sc.indexOf(Math.max(...sc)); const path = [s]; for (let t = T - 1; t >= 1; t--) { s = bp[t - 1][s]; path.unshift(s); }
  return path.map((j) => NOTE_NAMES[st[j].r] + (st[j].m ? 'm' : ''));
}
let mismatch = 0, total = 0;
for (let trial = 0; trial < 300; trial++) {
  const T = 12, frames = Array.from({ length: T }, () => Array.from({ length: 12 }, () => (rnd() < 0.5 ? rnd() : 0) + 0.05 * rnd()));
  const key = { tonic: Math.floor(rnd() * 12), mode: rnd() < 0.5 ? 'major' as const : 'minor' as const };
  const eng = estimateChordsInKey(frames, 1, key, { windowSeconds: 1, minMatch: -1 }), want = dpMap(frames, key);
  const got = eng.flatMap((s) => Array.from({ length: Math.round(s.end - s.start) }, () => s.chord));
  total++; if (got.join() !== want.join()) mismatch++;
}
console.log(`\nViterbi (engine, argmax-of-previous shortcut) vs full O(S^2) DP on random chroma: ${mismatch}/${total} paths differ`);
// ---- 6. function score scale vs correlation scale
const prog = (xs: [number, boolean][]): Step[] => xs.map(([root, minor]) => ({ root, minor, seconds: 2 }));
const progs: Record<string, Step[]> = {
  'I-vi-IV-V (C)': prog([[0, false], [9, true], [5, false], [7, false], [0, false], [9, true], [5, false], [7, false], [0, false]]),
  'ii-V-I (C) x2': prog([[2, true], [7, false], [0, false], [2, true], [7, false], [0, false]]),
  'vi-IV-I-V (C)': prog([[9, true], [5, false], [0, false], [7, false], [9, true], [5, false], [0, false], [7, false]]),
};
console.log('function score f over 24 keys (min / true key / max) and lambda*f spread vs typical profile-correlation gaps (0.01-0.15):');
for (const [name, st] of Object.entries(progs)) { const f: number[] = []; for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as const) f.push(functionScore(st, { tonic: t, mode })); console.log(`  ${name}: f(C maj)=${functionScore(st, { tonic: 0, mode: 'major' }).toFixed(2)} min=${Math.min(...f).toFixed(2)} max=${Math.max(...f).toFixed(2)} ; lambda*f(C)-lambda*f(next best) = ${(FUNCTION_LAMBDA * (functionScore(st, { tonic: 0, mode: 'major' }) - [...f].sort((a, b) => b - a)[1])).toFixed(3)}`); }
