/** Audit of src/mcore/core/window.ts and fft.ts: window figures of merit, FFT vs naive DFT, Parseval, magnitude normalisation. */
import { FFT } from '../../src/mcore/core/fft';
import { blackmanHarris62, hann } from '../../src/mcore/core/window';
const N = 8192;
// Dense DTFT magnitude of a window: W(nu) at fractional bin nu, via zero-padded FFT (x16)
function dtft(w: Float64Array, pad = 16) {
  const M = w.length * pad, fft = new FFT(M), re = new Float64Array(M), im = new Float64Array(M);
  re.set(w); fft.transform(re, im);
  return Float64Array.from({ length: M / 2 }, (_, k) => Math.hypot(re[k], im[k]));
}
function metrics(name: string, w: Float64Array) {
  const pad = 16, W = dtft(w, pad), sum = w.reduce((a, b) => a + b, 0), sq = w.reduce((a, b) => a + b * b, 0);
  const cg = sum / w.length, enbw = (w.length * sq) / (sum * sum);
  // scalloping: response at half bin relative to peak
  const scallop = 20 * Math.log10(W[pad / 2] / W[0]);
  // first null then highest side lobe
  let k = 1; while (W[k] < W[k - 1] || k < pad / 2) k++; // descend to the first minimum
  let kk = pad; while (W[kk + 1] < W[kk] || W[kk] > W[kk - 1]) kk++; // approximate first null
  let side = 0; for (let i = kk; i < W.length; i++) side = Math.max(side, W[i]);
  // -3 dB width in bins
  let h = 0; while (W[h] > W[0] / Math.SQRT2) h++;
  console.log(`${name.padEnd(22)} coherentGain=${cg.toFixed(5)} ENBW=${enbw.toFixed(4)} bins  scallop(0.5 bin)=${scallop.toFixed(3)} dB  firstNull~${(kk / pad).toFixed(2)} bins  maxSidelobe=${(20 * Math.log10(side / W[0])).toFixed(2)} dB  -3dB width=${((2 * h) / pad).toFixed(3)} bins`);
}
metrics('hann (periodic)', hann(N));
metrics('blackmanHarris62', blackmanHarris62(N));
// Reference windows for the claim
const bh4 = new Float64Array(N).map((_, i) => { const x = (2 * Math.PI * i) / N; return 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x); });
metrics('4-term BH (-92 dB)', bh4);
const bh3b = new Float64Array(N).map((_, i) => { const x = (2 * Math.PI * i) / N; return 0.42323 - 0.49755 * Math.cos(x) + 0.07922 * Math.cos(2 * x); });
metrics('3-term BH (-67 dB)', bh3b);
console.log('coefficient sum a0+a1... (w(0) should be 0.01 for the -61 dB 3-term min):', (0.44959 - 0.49364 + 0.05677).toFixed(5));
// Exact minimum 3-term: Harris 1978 table 0.44959 0.49364 0.05677 (-61.0 dB peak sidelobe, "minimum 3-term"); there is no -62 dB 3-term in the paper.

// FFT vs naive DFT
const n = 256, rng = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; })();
const x = Float64Array.from({ length: n }, rng), f = new FFT(n), re = Float64Array.from(x), im = new Float64Array(n);
f.transform(re, im);
let maxErr = 0;
for (let k = 0; k < n; k++) { let sr = 0, si = 0; for (let t = 0; t < n; t++) { const a = (-2 * Math.PI * k * t) / n; sr += x[t] * Math.cos(a); si += x[t] * Math.sin(a); } maxErr = Math.max(maxErr, Math.hypot(sr - re[k], si - im[k])); }
console.log('FFT vs naive DFT max abs error (n=256):', maxErr.toExponential(2));
let e = 0, E = 0; for (let t = 0; t < n; t++) e += x[t] * x[t]; for (let k = 0; k < n; k++) E += re[k] ** 2 + im[k] ** 2;
console.log('Parseval: sum|x|^2 =', e.toFixed(6), ' sum|X|^2/n =', (E / n).toFixed(6));
// Magnitude normalisation: bin-centred sine of amplitude A, window w -> |X[k]| = A * sum(w)/2 (not A): engine does not normalise
const A = 0.5, k0 = 1000, sig = Float32Array.from({ length: N }, (_, i) => A * Math.sin((2 * Math.PI * k0 * i) / N)), mag = new Float64Array(N / 2 + 1);
const w = blackmanHarris62(N), fft = new FFT(N); fft.magnitude(sig, w, mag);
console.log('sine A=0.5 bin-centred: |X|=', mag[k0].toFixed(3), ' A*sum(w)/2 =', ((A * w.reduce((a, b) => a + b, 0)) / 2).toFixed(3), '(un-normalised; all consumers use ratios to the max, so scale is irrelevant)');
