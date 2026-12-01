import { FFT } from '../fft';

/**
 * Impulse responses: Farina's exponential sine sweep with its inverse filter, and the IR of a measured transfer function.
 *
 * Farina, "Simultaneous measurement of impulse response and distortion with a swept-sine technique", AES 108th Convention,
 * preprint 5093, 2000. Written from the paper's formulas.
 *
 * Sweep: x(t) = sin(2π f1 L (e^{t/L} − 1)), 0 <= t <= T, with L = T / ln(f2/f1). Its instantaneous frequency f1·e^{t/L}
 * rises exponentially, so it spends equal time per octave and its spectrum falls 3 dB/octave (pink).
 *
 * Inverse filter: the time-reversed sweep with an amplitude envelope proportional to its instantaneous frequency. Played
 * backwards it starts at f2 and falls, so the envelope decays 6 dB per octave over time (Farina's wording); in frequency it
 * rises +3 dB/octave, which exactly undoes the sweep's −3 dB/octave and makes the product of the two spectra flat.
 * Convolving the recording with it compresses the sweep into an impulse.
 *
 * Why distortion appears before t = 0: the k-th harmonic of the sweep at time t has frequency k·f1·e^{t/L} = f1·e^{(t + L ln k)/L},
 * i.e. the linear sweep's frequency at the later time t + L·ln k. The inverse filter delays each frequency by an amount that
 * shrinks as the frequency rises, so the k-th harmonic is compressed to an impulse L·ln k seconds EARLIER than the linear
 * response. Harmonic products therefore land at negative times, −L ln 2, −L ln 3, …, cleanly separated from the linear IR,
 * which a time window can keep alone.
 */
export interface LogSweep {
  signal: Float64Array;
  /** Inverse filter; deconvolve(recording, sweep) applies it. Scaled so that sweep ⊛ inverse has unit gain in the band. */
  inverse: Float64Array;
  f1: number;
  f2: number;
  seconds: number;
  sampleRate: number;
  /** L = T / ln(f2/f1) in seconds: the k-th harmonic lands L·ln k before the linear response. */
  rate: number;
}

export interface SweepOptions {
  /** Half-Hann fade-in in seconds (default 0.05) and fade-out (default 0.005): they stop the clicks that would spread energy. */
  fadeIn?: number;
  fadeOut?: number;
}

export const nextPow2 = (n: number): number => { let p = 2; while (p < n) p *= 2; return p; };

export function logSweep(f1: number, f2: number, seconds: number, sampleRate: number, opts: SweepOptions = {}): LogSweep {
  if (!(f1 > 0 && f2 > f1 && f2 <= sampleRate / 2)) throw new Error(`need 0 < f1 < f2 <= sampleRate/2, got ${f1}, ${f2}`);
  const len = Math.round(seconds * sampleRate);
  const L = seconds / Math.log(f2 / f1);
  const signal = new Float64Array(len), inverse = new Float64Array(len);
  const fi = Math.round((opts.fadeIn ?? 0.05) * sampleRate), fo = Math.round((opts.fadeOut ?? 0.005) * sampleRate);
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    let g = 1;
    if (i < fi) g = 0.5 - 0.5 * Math.cos((Math.PI * i) / fi);
    if (len - 1 - i < fo) g *= 0.5 - 0.5 * Math.cos((Math.PI * (len - 1 - i)) / fo);
    signal[i] = g * Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1));
  }
  for (let i = 0; i < len; i++) {
    const tSweep = (len - 1 - i) / sampleRate; // the inverse plays the sweep backwards
    inverse[i] = signal[len - 1 - i] * (f1 / f2) * Math.exp(tSweep / L); // envelope ∝ f(t) / f2
  }
  // scale: mean |S·Inv| over the inner band [2 f1, f2 / 2] is 1
  const n = nextPow2(2 * len);
  const fft = new FFT(n);
  const sr = new Float64Array(n), si = new Float64Array(n), ir = new Float64Array(n), ii = new Float64Array(n);
  sr.set(signal); ir.set(inverse);
  fft.transform(sr, si); fft.transform(ir, ii);
  let sum = 0, count = 0;
  for (let k = Math.ceil((2 * f1 * n) / sampleRate); k <= Math.floor((f2 / 2) * n / sampleRate); k++) { sum += Math.hypot(sr[k], si[k]) * Math.hypot(ir[k], ii[k]); count++; }
  const scale = count > 0 ? count / sum : 1;
  for (let i = 0; i < len; i++) inverse[i] *= scale;
  return { signal, inverse, f1, f2, seconds, sampleRate, rate: L };
}

/** Time offset (seconds, positive) by which the k-th harmonic's response precedes the linear response: L·ln k. */
export const harmonicLeadSeconds = (sweep: LogSweep, k: number): number => sweep.rate * Math.log(k);

/** Linear convolution by FFT. */
export function convolve(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const outLen = a.length + b.length - 1;
  const n = nextPow2(outLen);
  const fft = new FFT(n);
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  for (let i = 0; i < a.length; i++) ar[i] = a[i];
  for (let i = 0; i < b.length; i++) br[i] = b[i];
  fft.transform(ar, ai); fft.transform(br, bi);
  for (let k = 0; k < n; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
  fft.inverse(ar, ai);
  return ar.slice(0, outLen);
}

export interface SweepImpulse {
  /** Full deconvolution output; ir[zeroIndex] is t = 0 of the linear response, harmonics sit before it. */
  ir: Float64Array;
  zeroIndex: number;
  sampleRate: number;
}

/** Deconvolve a recording of the sweep (recording started with the sweep) into the impulse response. */
export function deconvolve(recording: ArrayLike<number>, sweep: LogSweep): SweepImpulse {
  return { ir: convolve(recording, sweep.inverse), zeroIndex: sweep.inverse.length - 1, sampleRate: sweep.sampleRate };
}

export interface IrFromTransferOptions {
  /** Coherence per bin; bins below `minCoherence` are zeroed before the inverse transform (noise-floor regularisation). */
  coherence?: ArrayLike<number>;
  minCoherence?: number;
}

/**
 * Impulse response (length n = 2·(bins − 1), circular: negative times wrap to the end) from a one-sided transfer function,
 * e.g. H1 from Welch-averaged spectra. The IR is only as long as the analysis frame, so it suits direct sound and early
 * reflections; use the sweep for reverberant tails.
 */
export function irFromTransfer(re: ArrayLike<number>, im: ArrayLike<number>, opts: IrFromTransferOptions = {}): Float64Array {
  const bins = re.length, n = 2 * (bins - 1);
  const minCoh = opts.minCoherence ?? 0;
  const xr = new Float64Array(n), xi = new Float64Array(n);
  for (let k = 0; k < bins; k++) {
    const keep = !opts.coherence || opts.coherence[k] >= minCoh;
    if (!keep) continue;
    xr[k] = re[k]; xi[k] = k === 0 || k === bins - 1 ? 0 : im[k];
    if (k > 0 && k < bins - 1) { xr[n - k] = xr[k]; xi[n - k] = -xi[k]; }
  }
  new FFT(n).inverse(xr, xi);
  return xr;
}
