/**
 * Fractional-octave smoothing of a spectrum sampled on a linear grid (bin k at k·binHz, k = 0 .. size/2).
 *
 * Each bin is replaced by the average over the band [f·2^(−1/2b), f·2^(1/2b)] (width f·(2^(1/2b) − 2^(−1/2b))), b = 3, 6, 12,
 * 24 or 48 for 1/3 … 1/48 octave. The window widens with frequency, which is how hearing and loudspeaker work read a curve.
 *
 * - Power smoothing averages |H|² and returns the square root: the right view of magnitude (energy is kept; a comb filter's
 *   notches fill in to √(1 + a²) once the window spans several teeth).
 * - Complex smoothing averages H itself: phase is kept, but late reflections cancel in the average (their phase spins),
 *   so it approximates the direct-sound response. Use it for phase views and alignment.
 *
 * Bin 0 (DC) is left as it is; at the lowest bins, where the window is narrower than a bin, the bin itself is the average.
 */
export type OctaveFraction = 3 | 6 | 12 | 24 | 48;

function bounds(k: number, b: number, last: number): [number, number] {
  const e = Math.pow(2, 1 / (2 * b));
  const lo = Math.max(1, Math.ceil(k / e - 1e-9)), hi = Math.min(last, Math.floor(k * e + 1e-9));
  return lo > hi ? [k, k] : [Math.min(lo, k), Math.max(hi, k)];
}

function prefix(v: ArrayLike<number>, f: (x: number, k: number) => number): Float64Array {
  const p = new Float64Array(v.length + 1);
  for (let k = 0; k < v.length; k++) p[k + 1] = p[k] + f(v[k], k);
  return p;
}

/** Power (energy) fractional-octave smoothing of a magnitude spectrum: sqrt(mean |H|²) over the window. */
export function smoothPower(magnitude: ArrayLike<number>, fraction: OctaveFraction | number): Float64Array {
  const n = magnitude.length, out = new Float64Array(n), last = n - 1;
  const p = prefix(magnitude, (x) => x * x);
  if (n > 0) out[0] = magnitude[0];
  for (let k = 1; k < n; k++) { const [lo, hi] = bounds(k, fraction, last); out[k] = Math.sqrt((p[hi + 1] - p[lo]) / (hi - lo + 1)); }
  return out;
}

/** Complex fractional-octave smoothing: the mean of H (real and imaginary parts) over the window. */
export function smoothComplex(re: ArrayLike<number>, im: ArrayLike<number>, fraction: OctaveFraction | number): { re: Float64Array; im: Float64Array } {
  const n = re.length, or = new Float64Array(n), oi = new Float64Array(n), last = n - 1;
  const pr = prefix(re, (x) => x), pi = prefix(im, (x) => x);
  if (n > 0) { or[0] = re[0]; oi[0] = im[0]; }
  for (let k = 1; k < n; k++) {
    const [lo, hi] = bounds(k, fraction, last), c = hi - lo + 1;
    or[k] = (pr[hi + 1] - pr[lo]) / c; oi[k] = (pi[hi + 1] - pi[lo]) / c;
  }
  return { re: or, im: oi };
}
