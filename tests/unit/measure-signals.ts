// Synthetic signals for the measurement tests (seeded, deterministic). Not a test file itself.
import { FFT } from '../../src/mcore/core/fft';

export function rng(seed: number): () => number { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function gaussian(n: number, seed: number, sigma = 1): Float64Array {
  const r = rng(seed), out = new Float64Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = Math.max(r(), 1e-300), v = r(), m = sigma * Math.sqrt(-2 * Math.log(u));
    out[i] = m * Math.cos(2 * Math.PI * v); if (i + 1 < n) out[i + 1] = m * Math.sin(2 * Math.PI * v);
  }
  return out;
}

export function fir(x: ArrayLike<number>, h: ArrayLike<number>): Float64Array {
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) { let s = 0; for (let k = 0; k < h.length && k <= i; k++) s += h[k] * x[i - k]; y[i] = s; }
  return y;
}

export interface Biquad { b: [number, number, number]; a: [number, number, number] }
/** RBJ peaking EQ (a minimum-phase biquad). */
export function peaking(f0: number, gainDb: number, q: number, fs: number): Biquad {
  const A = Math.pow(10, gainDb / 40), w = (2 * Math.PI * f0) / fs, al = Math.sin(w) / (2 * q), a0 = 1 + al / A;
  return { b: [(1 + al * A) / a0, (-2 * Math.cos(w)) / a0, (1 - al * A) / a0], a: [1, (-2 * Math.cos(w)) / a0, (1 - al / A) / a0] };
}
export function biquad(x: ArrayLike<number>, f: Biquad): Float64Array {
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = f.b[0] * x[i] + f.b[1] * x1 + f.b[2] * x2 - f.a[1] * y1 - f.a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
/** Complex response of a rational filter (num, den coefficients in z^-1) at frequency f. */
export function response(num: ArrayLike<number>, den: ArrayLike<number>, f: number, fs: number): [number, number] {
  const w = (2 * Math.PI * f) / fs;
  let nr = 0, ni = 0, dr = 0, di = 0;
  for (let k = 0; k < num.length; k++) { nr += num[k] * Math.cos(w * k); ni -= num[k] * Math.sin(w * k); }
  for (let k = 0; k < den.length; k++) { dr += den[k] * Math.cos(w * k); di -= den[k] * Math.sin(w * k); }
  const d = dr * dr + di * di;
  return [(nr * dr + ni * di) / d, (ni * dr - nr * di) / d];
}

/** Circular delay by `samples` (fractional allowed), an optional zero-phase gain per frequency and a constant phase shift `phase` (rad) on all
 * positive frequencies, applied by FFT. length must be a power of two. */
export function shapeCircular(x: Float64Array, samples: number, gain: (f: number) => number = () => 1, fs = 1, phase = 0): Float64Array {
  const n = x.length, fft = new FFT(n), re = Float64Array.from(x), im = new Float64Array(n);
  fft.transform(re, im);
  for (let k = 0; k <= n / 2; k++) {
    const w = (2 * Math.PI * k) / n, g = gain((k * fs) / n);
    const ph = k === 0 || k === n / 2 ? -w * samples : -w * samples + phase;
    const c = Math.cos(ph) * g, s = Math.sin(ph) * g;
    const r = re[k] * c - im[k] * s, i = re[k] * s + im[k] * c;
    if (k === 0 || k === n / 2) { re[k] = r; im[k] = 0; } else { re[k] = r; im[k] = i; re[n - k] = r; im[n - k] = -i; }
  }
  fft.inverse(re, im);
  return re;
}
