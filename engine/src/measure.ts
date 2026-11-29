/**
 * Dual-channel measurement of the Tonic engine: transfer function, coherence, impulse response and delay.
 *
 * Two synchronous channels: the reference x (the signal sent to the system, e.g. a loopback of the console or generator
 * output) and the measurement y (the microphone). For every frame, both are windowed and transformed, and the auto- and
 * cross-spectra are averaged:
 *
 *   Gxx = ⟨|X|²⟩, Gyy = ⟨|Y|²⟩, Gxy = ⟨X*·Y⟩
 *   H = Gxy / Gxx                      (H1 estimator: unbiased by noise at the microphone)
 *   γ² = |Gxy|² / (Gxx·Gyy)            (coherence, 0..1: how much of y is explained linearly by x)
 *
 * Everything else (band values, impulse response, arrival time) is derived from the averaged spectra, never from a
 * single frame. All maths is in double precision. No DOM, no app code: runs in a Worker and in Node tests.
 */
import { fftOf, hann, nextPow2 } from './fft';

export type WindowType = 'hann' | 'rect';

export interface TransferOptions {
  /**
   * Averaging length in frames. 0 = linear average of every frame since reset (for a fixed capture);
   * n > 0 = linear for the first n frames, then exponential with time constant n frames (for live views).
   */
  averaging?: number;
  window?: WindowType;
}

/** Averaged spectra of a dual-channel measurement. Bins 0..fftSize/2. Plain data: can be posted between threads and stored. */
export interface TransferResult {
  sampleRate: number;
  fftSize: number;
  binHz: number;
  gxx: Float64Array;
  gyy: Float64Array;
  gxyRe: Float64Array;
  gxyIm: Float64Array;
  /** Frames averaged so far. Coherence is meaningless (always 1) with a single frame. */
  frames: number;
  /** Seconds the reference was delayed before analysis (delay compensation). Absolute times include it. */
  compensation: number;
}

export class TransferAnalyzer {
  readonly bins: number;
  private readonly win: Float64Array;
  private readonly zr: Float64Array;
  private readonly zi: Float64Array;
  private gxx: Float64Array;
  private gyy: Float64Array;
  private gxyRe: Float64Array;
  private gxyIm: Float64Array;
  private frames = 0;
  averaging: number;

  constructor(readonly sampleRate: number, readonly fftSize: number, opts: TransferOptions = {}) {
    fftOf(fftSize); // validates the size
    this.bins = fftSize / 2 + 1;
    this.averaging = opts.averaging ?? 0;
    this.win = opts.window === 'rect' ? new Float64Array(fftSize).fill(1) : hann(fftSize);
    this.zr = new Float64Array(fftSize);
    this.zi = new Float64Array(fftSize);
    this.gxx = new Float64Array(this.bins);
    this.gyy = new Float64Array(this.bins);
    this.gxyRe = new Float64Array(this.bins);
    this.gxyIm = new Float64Array(this.bins);
  }

  get count() { return this.frames; }

  reset(): void {
    this.frames = 0;
    this.gxx.fill(0); this.gyy.fill(0); this.gxyRe.fill(0); this.gxyIm.fill(0);
  }

  /**
   * Adds one frame: fftSize samples of `ref` from `refOffset` and of `meas` from `measOffset`. The channels must be
   * sample-synchronous (same device, same clock); a reference offset earlier than the measurement one is how delay
   * compensation is applied. Both channels go through one complex FFT (x + j·y), then are separated.
   */
  push(ref: ArrayLike<number>, meas: ArrayLike<number>, refOffset = 0, measOffset = refOffset): void {
    const n = this.fftSize, zr = this.zr, zi = this.zi, w = this.win;
    if (refOffset < 0 || measOffset < 0 || ref.length < refOffset + n || meas.length < measOffset + n) throw new RangeError('Frame shorter than the FFT size');
    for (let i = 0; i < n; i++) { zr[i] = ref[refOffset + i] * w[i]; zi[i] = meas[measOffset + i] * w[i]; }
    fftOf(n).forward(zr, zi);

    this.frames++;
    const a = this.averaging > 0 ? Math.max(1 / this.frames, 1 / this.averaging) : 1 / this.frames;
    for (let k = 0; k < this.bins; k++) {
      const m = k === 0 ? 0 : n - k;
      const ar = zr[k], ai = zi[k], cr = zr[m], ci = zi[m];
      // X = (Z[k] + conj Z[N−k]) / 2, Y = (Z[k] − conj Z[N−k]) / 2j
      const xr = (ar + cr) / 2, xi = (ai - ci) / 2;
      const yr = (ai + ci) / 2, yi = (cr - ar) / 2;
      const pxx = xr * xr + xi * xi, pyy = yr * yr + yi * yi;
      const pr = xr * yr + xi * yi, pi = xr * yi - xi * yr;
      this.gxx[k] += a * (pxx - this.gxx[k]);
      this.gyy[k] += a * (pyy - this.gyy[k]);
      this.gxyRe[k] += a * (pr - this.gxyRe[k]);
      this.gxyIm[k] += a * (pi - this.gxyIm[k]);
    }
  }

  /** A copy of the current averages. */
  snapshot(compensation = 0): TransferResult {
    return {
      sampleRate: this.sampleRate, fftSize: this.fftSize, binHz: this.sampleRate / this.fftSize,
      gxx: this.gxx.slice(), gyy: this.gyy.slice(), gxyRe: this.gxyRe.slice(), gxyIm: this.gxyIm.slice(),
      frames: this.frames, compensation,
    };
  }
}

/** Per-bin transfer function and coherence. */
export function transfer(r: TransferResult): { re: Float64Array; im: Float64Array; mag: Float64Array; phase: Float64Array; coherence: Float64Array } {
  const n = r.gxx.length;
  const re = new Float64Array(n), im = new Float64Array(n), mag = new Float64Array(n), phase = new Float64Array(n), coherence = new Float64Array(n);
  const floor = noiseFloor(r.gxx);
  for (let k = 0; k < n; k++) {
    const gxx = r.gxx[k];
    if (!(gxx > floor)) continue;
    re[k] = r.gxyRe[k] / gxx; im[k] = r.gxyIm[k] / gxx;
    mag[k] = Math.hypot(re[k], im[k]); phase[k] = Math.atan2(im[k], re[k]);
    const d = gxx * r.gyy[k];
    coherence[k] = d > 0 ? Math.min(1, (r.gxyRe[k] ** 2 + r.gxyIm[k] ** 2) / d) : 0;
  }
  return { re, im, mag, phase, coherence };
}

export interface BandValue {
  /** Centre frequency, Hz. */
  f: number;
  re: number;
  im: number;
  /** |H|, linear. */
  mag: number;
  /** ∠H in radians, (−π, π]. */
  phase: number;
  /** Band coherence, 0..1. */
  coherence: number;
  /** Bins used. */
  bins: number;
}

export interface BandOptions {
  /** Band width as a fraction of an octave: 24 = 1/24 octave. */
  fraction?: number;
  /**
   * Extra delay in seconds applied to the measured path (negative to move the time origin later). The compensation of the
   * result is always removed first, so the phase is that of the true path from the reference.
   */
  delay?: number;
}

/**
 * Transfer function and coherence over a fractional-octave band around f, from the averaged spectra:
 * H = ΣGxy / ΣGxx and γ² = |ΣGxy|² / (ΣGxx·ΣGyy). Each bin is first rotated by its own e^(−jω·delay), so delays do not smear the band.
 */
export function band(r: TransferResult, f: number, opts: BandOptions = {}): BandValue {
  const fraction = opts.fraction ?? 24;
  const shift = (opts.delay ?? 0) + r.compensation;
  const half = 2 ** (1 / (2 * fraction));
  const last = r.gxx.length - 1;
  let lo = Math.max(1, Math.ceil(f / half / r.binHz)), hi = Math.min(last, Math.floor((f * half) / r.binHz));
  if (hi < lo) lo = hi = Math.min(last, Math.max(1, Math.round(f / r.binHz)));
  let sxx = 0, syy = 0, sr = 0, si = 0;
  for (let k = lo; k <= hi; k++) {
    const ang = -2 * Math.PI * k * r.binHz * shift, c = Math.cos(ang), s = Math.sin(ang);
    sxx += r.gxx[k]; syy += r.gyy[k];
    sr += r.gxyRe[k] * c - r.gxyIm[k] * s;
    si += r.gxyRe[k] * s + r.gxyIm[k] * c;
  }
  if (!(sxx > 0)) return { f, re: 0, im: 0, mag: 0, phase: 0, coherence: 0, bins: hi - lo + 1 };
  const re = sr / sxx, im = si / sxx;
  const coherence = syy > 0 ? Math.min(1, (sr * sr + si * si) / (sxx * syy)) : 0;
  return { f, re, im, mag: Math.hypot(re, im), phase: Math.atan2(im, re), coherence, bins: hi - lo + 1 };
}

export interface ImpulseOptions {
  /** Pass band, Hz. Outside it the response is faded out over one octave (raised cosine), to avoid ringing. */
  fmin?: number;
  fmax?: number;
}

/**
 * Impulse response from the averaged transfer function, and its envelope (magnitude of the analytic signal).
 * Index i is the lag i/sampleRate after the compensation; indices above fftSize/2 are negative lags (circular).
 */
export function impulseResponse(r: TransferResult, opts: ImpulseOptions = {}): { ir: Float64Array; envelope: Float64Array } {
  const n = r.fftSize, half = n / 2;
  const fmin = opts.fmin ?? 0, fmax = opts.fmax ?? r.sampleRate / 2;
  const zr = new Float64Array(n), zi = new Float64Array(n);
  const floor = noiseFloor(r.gxx);
  for (let k = 0; k <= half; k++) {
    const gxx = r.gxx[k];
    if (!(gxx > floor)) continue;
    const w = taper(k * r.binHz, fmin, fmax);
    if (w === 0) continue;
    const g = (k === 0 || k === half ? 1 : 2) * w / gxx; // analytic signal: positive frequencies doubled, negatives zero
    zr[k] = r.gxyRe[k] * g; zi[k] = r.gxyIm[k] * g;
  }
  fftOf(n).inverse(zr, zi);
  const envelope = new Float64Array(n);
  for (let i = 0; i < n; i++) envelope[i] = Math.hypot(zr[i], zi[i]);
  return { ir: zr, envelope };
}

export interface Arrival {
  /** Absolute arrival time in seconds after the reference (compensation included). */
  seconds: number;
  /** Peak of the envelope over its RMS: above ~6 is a clear arrival, under 3 is doubtful. */
  peakRatio: number;
  /** +1 or −1: sign of the impulse response at the peak (polarity of the arrival). */
  polarity: 1 | -1;
}

/** Arrival time: peak of the impulse-response envelope in the band, refined to a fraction of a sample. */
export function arrival(r: TransferResult, opts: ImpulseOptions & { maxLag?: number } = {}): Arrival {
  const { ir, envelope } = impulseResponse(r, opts);
  const n = r.fftSize;
  const maxLag = Math.min(n / 2 - 1, Math.round((opts.maxLag ?? Infinity) * r.sampleRate) || n / 2 - 1);
  let best = 0, bestV = -1;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const v = envelope[(lag + n) % n];
    if (v > bestV) { bestV = v; best = lag; }
  }
  const at = (l: number) => envelope[(l + n) % n];
  const frac = parabolic(at(best - 1), at(best), at(best + 1));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += envelope[i] * envelope[i];
  const rms = Math.sqrt(sum / n);
  return {
    seconds: r.compensation + (best + frac) / r.sampleRate,
    peakRatio: rms > 0 ? bestV / rms : 0,
    polarity: ir[(best + n) % n] < 0 ? -1 : 1,
  };
}

export interface DelayEstimate {
  /** Delay of `meas` after `ref`, seconds (negative when meas leads). */
  seconds: number;
  /** Nearest whole number of samples, for delay compensation. */
  samples: number;
  /** Peak over RMS of the correlation: above ~8 is reliable. */
  peakRatio: number;
}

/**
 * Coarse delay between two synchronous recordings (GCC-PHAT: whitened cross-correlation, so it does not depend on the
 * spectrum of the signal or the room). Used to find the delay compensation before a transfer-function measurement,
 * which can then use an FFT shorter than the propagation delay. Zero-padded: no circular wrap.
 */
export function findDelay(ref: ArrayLike<number>, meas: ArrayLike<number>, sampleRate: number, opts: { maxLag?: number; fmin?: number; fmax?: number } = {}): DelayEstimate {
  const len = Math.min(ref.length, meas.length);
  const n = nextPow2(2 * len);
  const f = fftOf(n);
  const xr = new Float64Array(n), xi = new Float64Array(n), yr = new Float64Array(n), yi = new Float64Array(n);
  for (let i = 0; i < len; i++) { xr[i] = ref[i]; yr[i] = meas[i]; }
  f.forward(xr, xi); f.forward(yr, yi);
  const binHz = sampleRate / n, fmin = opts.fmin ?? 0, fmax = opts.fmax ?? sampleRate / 2;
  let maxP = 0;
  for (let k = 0; k <= n / 2; k++) maxP = Math.max(maxP, Math.hypot(xr[k], xi[k]) * Math.hypot(yr[k], yi[k]));
  const rr = new Float64Array(n), ri = new Float64Array(n);
  for (let k = 0; k <= n / 2; k++) {
    const w = taper(k * binHz, fmin, fmax);
    const pr = xr[k] * yr[k] + xi[k] * yi[k], pi = xr[k] * yi[k] - xi[k] * yr[k];
    const m = Math.hypot(pr, pi);
    if (w === 0 || m < 1e-9 * maxP) continue;
    rr[k] = (w * pr) / m; ri[k] = (w * pi) / m;
    if (k > 0 && k < n / 2) { rr[n - k] = rr[k]; ri[n - k] = -ri[k]; }
  }
  f.inverse(rr, ri);
  const maxLag = Math.min(len - 1, Math.round((opts.maxLag ?? len / sampleRate) * sampleRate));
  let best = 0, bestV = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const v = rr[(lag + n) % n];
    if (v > bestV) { bestV = v; best = lag; }
  }
  const at = (l: number) => rr[(l + n) % n];
  const frac = parabolic(at(best - 1), at(best), at(best + 1));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += rr[i] * rr[i];
  const rms = Math.sqrt(sum / n);
  return { seconds: (best + frac) / sampleRate, samples: best, peakRatio: rms > 0 ? bestV / rms : 0 };
}

/** Bins whose reference power is below this carry no information (the generator had nothing there). */
function noiseFloor(gxx: Float64Array): number {
  let max = 0;
  for (let k = 0; k < gxx.length; k++) if (gxx[k] > max) max = gxx[k];
  return max * 1e-12;
}

/** 1 inside [fmin, fmax], raised-cosine fade to 0 over one octave outside. */
function taper(f: number, fmin: number, fmax: number): number {
  if (f <= 0) return fmin <= 0 ? 1 : 0;
  if (f < fmin) { const d = Math.log2(fmin / f); return d >= 1 ? 0 : Math.cos((Math.PI * d) / 2) ** 2; }
  if (f > fmax) { const d = Math.log2(f / fmax); return d >= 1 ? 0 : Math.cos((Math.PI * d) / 2) ** 2; }
  return 1;
}

/** Offset (−0.5..0.5) of the vertex of the parabola through three equally spaced points. */
function parabolic(a: number, b: number, c: number): number {
  const d = a - 2 * b + c;
  return d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0;
}
