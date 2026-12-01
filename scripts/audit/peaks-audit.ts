/** Audit of src/mcore/core/spectral.ts: frequency-estimation bias of three interpolators and bass resolution at N=8192, sr=44100. */
import { FFT } from '../../src/mcore/core/fft';
import { blackmanHarris62 } from '../../src/mcore/core/window';
import { spectralPeaks } from '../../src/mcore/core/spectral';
const SR = 44100, N = 8192, bin = SR / N, win = blackmanHarris62(N), fft = new FFT(N), mag = new Float64Array(N / 2 + 1);
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
function spectrum(tones: { f: number; a: number; ph?: number }[]) {
  const x = new Float32Array(N);
  for (const t of tones) for (let i = 0; i < N; i++) x[i] += t.a * Math.sin((2 * Math.PI * t.f * i) / SR + (t.ph ?? 0));
  fft.magnitude(x, win, mag);
}
function est(_f: number) {
  let k = 1; for (let i = 1; i < mag.length - 1; i++) if (mag[i] > mag[k]) k = i;
  const a = mag[k - 1], b = mag[k], c = mag[k + 1];
  const lin = (0.5 * (a - c)) / (a - 2 * b + c);
  const la = Math.log(a), lb = Math.log(b), lc = Math.log(c), lg = (0.5 * (la - lc)) / (la - 2 * lb + lc);
  // BH-specific: ratio estimator delta = g(c-a)/(a+b+c) calibrated by a small lookup built once
  return { lin: (k + lin) * bin, log: (k + lg) * bin, ratio: (k + ratioEst((c - a) / (a + b + c))) * bin };
}
// Calibrate ratio->delta for this window numerically (monotone map on [-0.5, 0.5])
const cal: [number, number][] = [];
for (let d = -0.5; d <= 0.5001; d += 0.01) { spectrum([{ f: 1000.0 * 0 + (Math.round(2000 / bin) + d) * bin, a: 1 }]); const k = Math.round(2000 / bin); cal.push([(mag[k + 1] - mag[k - 1]) / (mag[k - 1] + mag[k] + mag[k + 1]), d]); }
function ratioEst(r: number) { for (let i = 1; i < cal.length; i++) if (r <= cal[i][0]) { const [r0, d0] = cal[i - 1], [r1, d1] = cal[i]; return d0 + ((d1 - d0) * (r - r0)) / (r1 - r0); } return 0.5; }
// 1. single sine, random off-bin, random phase, several registers
console.log('single sine, 4000 random frequencies per band: max |error| and rms in cents (lin / log(engine) / ratio-calibrated)');
for (const [lo, hi] of [[40, 80], [80, 160], [160, 320], [320, 1000], [1000, 5000]]) {
  const m = { lin: 0, log: 0, ratio: 0 }, s = { lin: 0, log: 0, ratio: 0 }; const R = 600;
  for (let r = 0; r < R; r++) { const f = lo + rnd() * (hi - lo); spectrum([{ f, a: 1, ph: rnd() * 6.28 }]); const e = est(f);
    for (const key of ['lin', 'log', 'ratio'] as const) { const c = Math.abs(cents(e[key], f)); m[key] = Math.max(m[key], c); s[key] += c * c; } }
  console.log(`${lo}-${hi} Hz`.padEnd(12), (['lin', 'log', 'ratio'] as const).map((k) => `${k}: max ${m[k].toFixed(2)} rms ${Math.sqrt(s[k] / R).toFixed(2)}`).join(' | '));
}
// Bias curve of the engine estimator vs fractional offset (bins)
console.log('engine (log-parabolic) bias in bins at offsets 0..0.5:', [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((d) => { const f = (Math.round(2000 / bin) + d) * bin; spectrum([{ f, a: 1 }]); return ((est(f).log - f) / bin).toFixed(4); }).join(' '));
// 2. resolution of two sines: separation (bins) at which two local maxima exist, equal amplitude and 10 dB apart
function nPeaks(f1: number, f2: number, a2: number) { spectrum([{ f: f1, a: 1 }, { f: f2, a: a2, ph: 1 }]); return spectralPeaks(mag, SR, N, { minHz: 20, maxHz: 400, relThreshold: 0.05 }); }
for (const a2 of [1, 0.316]) {
  let found = -1; for (let d = 1; d < 8; d += 0.05) if (nPeaks(100, 100 + d * bin, a2).length >= 2) { found = d; break; }
  console.log(`two sines amp ratio ${a2}: second local maximum appears at separation >= ${found.toFixed(2)} bins = ${(found * bin).toFixed(1)} Hz`);
}
// 3. musical intervals: lowest root f at which interval is >= 4 bins (5 for safety)
for (const [name, ratio] of [['semitone', 2 ** (1 / 12)], ['whole tone', 2 ** (2 / 12)], ['minor third', 2 ** (3 / 12)], ['major third', 2 ** (4 / 12)], ['fifth', 2 ** (7 / 12)]] as const)
  console.log(`${name}: separation = ${(ratio - 1).toFixed(4)} f; 4-bin separation (${(4 * bin).toFixed(1)} Hz) reached for f >= ${((4 * bin) / (ratio - 1)).toFixed(0)} Hz`);
// 4. interference: a 10 dB weaker neighbour at separation d bins perturbs the strong peak estimate; error in cents at f
console.log('error of engine estimate of a strong peak at 82.4 Hz (E2) with a 10 dB weaker partial d bins away (max over relative phase):');
for (const d of [2, 3, 4, 6, 8, 12]) { let worst = 0; for (let ph = 0; ph < 6.28; ph += 0.4) { spectrum([{ f: 82.41, a: 1 }, { f: 82.41 + d * bin, a: 0.316, ph }]); let k = 1; for (let i = 2; i < 40; i++) if (mag[i] > mag[k]) k = i; const e = est(82.41); worst = Math.max(worst, Math.abs(cents(e.log, 82.41))); } console.log(`  d=${d} bins (${(d * bin).toFixed(1)} Hz): max error ${worst.toFixed(1)} cents`); }
console.log('one bin at f is', (1200 * Math.log2(1 + bin / 41.2)).toFixed(0), 'cents at 41.2 Hz,', (1200 * Math.log2(1 + bin / 110)).toFixed(0), 'cents at 110 Hz,', (1200 * Math.log2(1 + bin / 440)).toFixed(0), 'cents at 440 Hz');
