import { FFT } from '../fft';
import { unwrapPhase } from './spectra';

/**
 * Minimum phase, excess phase and group delay (Oppenheim & Schafer, "Discrete-Time Signal Processing", the real cepstrum
 * and its folding to the minimum-phase sequence).
 *
 * A minimum-phase system's phase is fixed by its magnitude, and an equaliser (itself minimum phase) can invert it: correcting
 * the magnitude also corrects the phase. Whatever phase is left after removing the minimum phase is "excess phase": pure
 * delay (linear) plus all-pass behaviour (reflections louder than the direct sound, non-minimum-phase room notches, crossover
 * all-pass terms). EQ cannot undo excess phase; boosting a notch that has it wastes headroom and does not fill it.
 *
 * Inputs are one-sided spectra with size/2 + 1 bins (size a power of two). Use a long grid: the cepstrum aliases when the
 * response has features longer than the transform.
 */

/** Minimum phase (radians, size/2 + 1 bins) of a magnitude response, via the folded real cepstrum. */
export function minimumPhase(magnitude: ArrayLike<number>): Float64Array {
  const bins = magnitude.length, n = 2 * (bins - 1);
  let peak = 0;
  for (let k = 0; k < bins; k++) peak = Math.max(peak, magnitude[k]);
  const floor = peak > 0 ? peak * 1e-10 : 1e-300; // −200 dB floor keeps log finite in true zeros
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < bins; k++) re[k] = Math.log(Math.max(magnitude[k], floor));
  for (let k = 1; k < bins - 1; k++) re[n - k] = re[k];
  const fft = new FFT(n);
  fft.inverse(re, im); // real cepstrum c[q]
  // fold: c_min[0] = c[0], c_min[q] = 2 c[q] for 0 < q < n/2, c_min[n/2] = c[n/2], zero for negative quefrencies
  for (let q = 1; q < n / 2; q++) re[q] *= 2;
  for (let q = n / 2 + 1; q < n; q++) re[q] = 0;
  im.fill(0);
  fft.transform(re, im); // log H_min = log|H| + i φ_min
  return im.slice(0, bins);
}

/** Group delay τ(f) = −dφ/dω in seconds, by central differences of an unwrapped phase on a grid of spacing binHz. */
export function groupDelay(phaseUnwrapped: ArrayLike<number>, binHz: number): Float64Array {
  const n = phaseUnwrapped.length, out = new Float64Array(n), dw = 2 * Math.PI * binHz;
  if (n < 2) return out;
  for (let k = 1; k < n - 1; k++) out[k] = -(phaseUnwrapped[k + 1] - phaseUnwrapped[k - 1]) / (2 * dw);
  out[0] = -(phaseUnwrapped[1] - phaseUnwrapped[0]) / dw;
  out[n - 1] = -(phaseUnwrapped[n - 1] - phaseUnwrapped[n - 2]) / dw;
  return out;
}

export interface PhaseParts {
  /** Measured phase, unwrapped. */
  measured: Float64Array;
  minimum: Float64Array;
  /** measured − minimum, unwrapped: a pure delay d gives −2π f d. */
  excess: Float64Array;
}

export function excessPhase(re: ArrayLike<number>, im: ArrayLike<number>): PhaseParts {
  const bins = re.length, mag = new Float64Array(bins), ph = new Float64Array(bins);
  for (let k = 0; k < bins; k++) { mag[k] = Math.hypot(re[k], im[k]); ph[k] = Math.atan2(im[k], re[k]); }
  const measured = unwrapPhase(ph);
  const minimum = minimumPhase(mag);
  const diff = new Float64Array(bins);
  for (let k = 0; k < bins; k++) diff[k] = measured[k] - minimum[k];
  return { measured, minimum, excess: unwrapPhase(diff) };
}

export interface EqSplitOptions {
  /** Band in Hz to judge (default: everything above DC). */
  band?: [number, number];
  /** Coherence per bin: bins below `minCoherence` (default 0.6) are never called EQ-able (noise or a time-variant room). */
  coherence?: ArrayLike<number>;
  minCoherence?: number;
  /**
   * Largest residual excess phase, after removing the bulk delay, still called EQ-able (default 45°). Applied both to the
   * value at the bin and to its swing (max − min) within the local window below.
   */
  maxResidualDegrees?: number;
  /**
   * Width of the local window, as 1/b octave (default 6). A non-minimum-phase notch (a reflection louder than the direct
   * sound, a room null) passes its residual phase through zero at the notch itself but swings fast around it: the swing
   * catches it where the value alone would not.
   */
  windowFraction?: number;
}

/** Max − min of v over the fractional-octave window around each bin (bounds grow monotonically, so two deques suffice). */
function localSwing(v: Float64Array, fraction: number): Float64Array {
  const n = v.length, out = new Float64Array(n), e = Math.pow(2, 1 / (2 * fraction));
  const maxQ: number[] = [], minQ: number[] = [];
  let mh = 0, ml = 0, next = 1; // deque heads and the next index to push
  for (let k = 1; k < n; k++) {
    const lo = Math.max(1, Math.min(k, Math.ceil(k / e - 1e-9))), hi = Math.min(n - 1, Math.max(k, Math.floor(k * e + 1e-9)));
    for (; next <= hi; next++) {
      while (maxQ.length > mh && v[maxQ[maxQ.length - 1]] <= v[next]) maxQ.pop();
      maxQ.push(next);
      while (minQ.length > ml && v[minQ[minQ.length - 1]] >= v[next]) minQ.pop();
      minQ.push(next);
    }
    while (maxQ[mh] < lo) mh++;
    while (minQ[ml] < lo) ml++;
    out[k] = v[maxQ[mh]] - v[minQ[ml]];
  }
  return out;
}

export interface EqSplit {
  minimumPhase: Float64Array;
  excessPhase: Float64Array;
  /** Group delay of the excess phase, in seconds. */
  excessGroupDelay: Float64Array;
  /** Bulk delay fitted to the excess phase in the band (what a delay line fixes), and the fitted phase intercept. */
  bulkDelaySeconds: number;
  phase0: number;
  /** Excess phase minus the fitted bulk delay: what neither EQ nor a delay line can fix. */
  residualExcess: Float64Array;
  /** 1 where the bin is in band, coherent, and its residual excess phase (value and local swing) is small: EQ can correct it. */
  eqable: Uint8Array;
}

/**
 * Decision aid: split a measured transfer function into the minimum-phase part (EQ-able) and the excess phase (not EQ-able),
 * after taking out the bulk delay. It is advice, not a rule: a bin is flagged EQ-able when its residual excess phase is small.
 */
export function splitEqable(re: ArrayLike<number>, im: ArrayLike<number>, binHz: number, opts: EqSplitOptions = {}): EqSplit {
  const bins = re.length;
  const lo = opts.band ? opts.band[0] : binHz, hi = opts.band ? opts.band[1] : Infinity;
  const minCoh = opts.minCoherence ?? 0.6, maxRes = ((opts.maxResidualDegrees ?? 45) * Math.PI) / 180;
  const parts = excessPhase(re, im);
  const inBand = (k: number) => k > 0 && k * binHz >= lo && k * binHz <= hi && (!opts.coherence || opts.coherence[k] >= minCoh);
  let sw = 0, sf = 0, sp = 0;
  for (let k = 0; k < bins; k++) if (inBand(k)) { const f = k * binHz; sw++; sf += f; sp += parts.excess[k]; }
  let slope = 0, intercept = 0;
  if (sw >= 2) {
    const fm = sf / sw, pm = sp / sw;
    let sff = 0, sfp = 0;
    for (let k = 0; k < bins; k++) if (inBand(k)) { const df = k * binHz - fm; sff += df * df; sfp += df * (parts.excess[k] - pm); }
    slope = sff > 0 ? sfp / sff : 0;
    intercept = pm - slope * fm;
  }
  const residual = new Float64Array(bins), eqable = new Uint8Array(bins);
  for (let k = 0; k < bins; k++) residual[k] = parts.excess[k] - (intercept + slope * k * binHz);
  const swing = localSwing(residual, opts.windowFraction ?? 6);
  for (let k = 0; k < bins; k++) eqable[k] = inBand(k) && Math.abs(residual[k]) <= maxRes && swing[k] <= maxRes ? 1 : 0;
  return {
    minimumPhase: parts.minimum, excessPhase: parts.excess, excessGroupDelay: groupDelay(parts.excess, binHz),
    bulkDelaySeconds: -slope / (2 * Math.PI), phase0: intercept, residualExcess: residual, eqable,
  };
}
