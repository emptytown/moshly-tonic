import { FFT } from '../fft';
import { hann } from '../window';

/**
 * Dual-channel spectra by Welch averaging (Bendat & Piersol, "Random Data", ch. 9 and 11).
 *
 * x is the reference (what was sent to the system), y the measurement (the microphone). Each frame is Hann-windowed,
 * frames overlap by `overlap` (default 50 %), and the auto-spectra Gxx, Gyy and the cross-spectrum Gxy = conj(X)·Y are
 * averaged over frames. Spectra are one-sided densities (units²/Hz), so ratios such as H1 and γ² do not depend on the scaling.
 *
 * Delay-compensate the reference before estimating H: an uncompensated delay d lowers coherence by roughly the window's
 * overlap with itself shifted by d (window "decorrelation") and biases |H| down by the same factor.
 */
export interface SpectraOptions {
  /** Frame size in samples, a power of two (default 4096). Frequency resolution is sampleRate / size. */
  size?: number;
  /** Fraction of a frame shared by neighbouring frames, 0 <= overlap < 1 (default 0.5). */
  overlap?: number;
}

export interface CrossSpectra {
  size: number;
  sampleRate: number;
  /** Number of averaged frames (the "number of averages"; the random error of every estimate falls as 1/sqrt(frames)). */
  frames: number;
  /** Bin spacing in Hz; bin k is at k * binHz, k = 0 .. size/2. */
  binHz: number;
  gxx: Float64Array;
  gyy: Float64Array;
  gxyRe: Float64Array;
  gxyIm: Float64Array;
}

export function crossSpectra(x: ArrayLike<number>, y: ArrayLike<number>, sampleRate: number, opts: SpectraOptions = {}): CrossSpectra {
  const size = opts.size ?? 4096;
  const overlap = opts.overlap ?? 0.5;
  if (!(overlap >= 0 && overlap < 1)) throw new Error(`overlap must be in [0, 1), got ${overlap}`);
  const hop = Math.max(1, Math.round(size * (1 - overlap)));
  const len = Math.min(x.length, y.length);
  if (len < size) throw new Error(`need at least ${size} samples per channel, got ${len}`);
  const fft = new FFT(size);
  const w = hann(size);
  let wss = 0;
  for (let i = 0; i < size; i++) wss += w[i] * w[i];
  const bins = size / 2 + 1;
  const gxx = new Float64Array(bins), gyy = new Float64Array(bins), gxyRe = new Float64Array(bins), gxyIm = new Float64Array(bins);
  const xr = new Float64Array(size), xi = new Float64Array(size), yr = new Float64Array(size), yi = new Float64Array(size);
  let frames = 0;
  for (let start = 0; start + size <= len; start += hop) {
    for (let i = 0; i < size; i++) { xr[i] = x[start + i] * w[i]; yr[i] = y[start + i] * w[i]; xi[i] = 0; yi[i] = 0; }
    fft.transform(xr, xi);
    fft.transform(yr, yi);
    for (let k = 0; k < bins; k++) {
      gxx[k] += xr[k] * xr[k] + xi[k] * xi[k];
      gyy[k] += yr[k] * yr[k] + yi[k] * yi[k];
      gxyRe[k] += xr[k] * yr[k] + xi[k] * yi[k]; // conj(X) * Y
      gxyIm[k] += xr[k] * yi[k] - xi[k] * yr[k];
    }
    frames++;
  }
  const scale = 1 / (frames * sampleRate * wss);
  for (let k = 0; k < bins; k++) {
    const s = k === 0 || k === size / 2 ? scale : 2 * scale;
    gxx[k] *= s; gyy[k] *= s; gxyRe[k] *= s; gxyIm[k] *= s;
  }
  return { size, sampleRate, frames, binHz: sampleRate / size, gxx, gyy, gxyRe, gxyIm };
}

export interface Complex { re: Float64Array; im: Float64Array }

/** H1 = Gxy / Gxx: unbiased when the noise is on the output (the microphone), the usual live case. Biased low by input noise. */
export function h1(s: CrossSpectra): Complex {
  const n = s.gxx.length, re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < n; k++) { const d = s.gxx[k]; if (d > 0) { re[k] = s.gxyRe[k] / d; im[k] = s.gxyIm[k] / d; } }
  return { re, im };
}

/** H2 = Gyy / Gyx (Gyx = conj(Gxy)): unbiased when the noise is on the input. Output noise biases |H2| high by (1 + 1/SNR). */
export function h2(s: CrossSpectra): Complex {
  const n = s.gxx.length, re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const m2 = s.gxyRe[k] * s.gxyRe[k] + s.gxyIm[k] * s.gxyIm[k];
    if (m2 > 0) { const f = s.gyy[k] / m2; re[k] = s.gxyRe[k] * f; im[k] = s.gxyIm[k] * f; } // Gyy / conj(Gxy) = Gyy·Gxy / |Gxy|²
  }
  return { re, im };
}

/**
 * Magnitude-squared coherence γ² = |Gxy|² / (Gxx·Gyy), in [0, 1]. With uncorrelated output noise, γ² = SNR / (1 + SNR) per bin,
 * and γ² = |H1| / |H2|. A single frame always gives γ² = 1: coherence only means something averaged over many frames.
 */
export function coherence(s: CrossSpectra): Float64Array {
  const n = s.gxx.length, out = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const d = s.gxx[k] * s.gyy[k];
    if (d > 0) out[k] = Math.min(1, (s.gxyRe[k] * s.gxyRe[k] + s.gxyIm[k] * s.gxyIm[k]) / d);
  }
  return out;
}

/** Wrap a phase to (-π, π]. */
export function wrapPhase(p: number): number {
  const t = p - 2 * Math.PI * Math.floor((p + Math.PI) / (2 * Math.PI));
  return t <= -Math.PI ? t + 2 * Math.PI : t;
}

/** Unwrap a phase sequence: add multiples of 2π so that neighbouring values differ by at most π. */
export function unwrapPhase(phase: ArrayLike<number>): Float64Array {
  const out = new Float64Array(phase.length);
  if (phase.length === 0) return out;
  out[0] = phase[0];
  for (let k = 1; k < phase.length; k++) out[k] = out[k - 1] + wrapPhase(phase[k] - phase[k - 1]);
  return out;
}

export interface TransferFunction {
  /** Bin centre frequencies in Hz. */
  freqs: Float64Array;
  re: Float64Array;
  im: Float64Array;
  magnitude: Float64Array;
  magnitudeDb: Float64Array;
  /** Wrapped phase in radians, (-π, π]. */
  phase: Float64Array;
  /** Unwrapped phase in radians (meaningful only where coherence is high and the delay has been compensated). */
  phaseUnwrapped: Float64Array;
  coherence: Float64Array;
}

export function transferFunction(s: CrossSpectra, estimator: 'H1' | 'H2' = 'H1'): TransferFunction {
  const { re, im } = estimator === 'H1' ? h1(s) : h2(s);
  const n = re.length;
  const freqs = new Float64Array(n), magnitude = new Float64Array(n), magnitudeDb = new Float64Array(n), phase = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    freqs[k] = k * s.binHz;
    magnitude[k] = Math.hypot(re[k], im[k]);
    magnitudeDb[k] = 20 * Math.log10(Math.max(magnitude[k], 1e-15));
    phase[k] = Math.atan2(im[k], re[k]);
  }
  return { freqs, re, im, magnitude, magnitudeDb, phase, phaseUnwrapped: unwrapPhase(phase), coherence: coherence(s) };
}
