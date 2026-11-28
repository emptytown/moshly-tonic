import { FFT } from '../fft';
import { coherence, unwrapPhase, wrapPhase, type CrossSpectra } from './spectra';

/**
 * Delay between the reference x and the measurement y (positive: y arrives after x), from averaged cross-spectra.
 *
 * Two estimators with different strengths:
 * - GCC-PHAT (Knapp & Carter, IEEE TASSP 24(4), 1976): whiten the cross-spectrum (Gxy / |Gxy|), inverse-transform to a sharp
 *   correlation peak, refine the peak by zero-padded interpolation and a parabola. Robust broadband and finds the arrival
 *   even with reflections, but in a narrow low band its peak is a broad, oscillating lobe, which costs precision and can
 *   jump by a whole period.
 * - Phase slope: weighted least squares on the unwrapped cross-spectrum phase, φ(f) ≈ φ0 − 2π f τ, with weights
 *   γ²/(1 − γ²) (the inverse of the phase variance, Bendat & Piersol). Gives τ and the constant φ0 (polarity, all-pass)
 *   separately, which is what sub/main alignment needs ("delay it" versus "flip polarity"). Requires the phase step
 *   per bin to stay under π (|τ - coarse| < size / (2 sampleRate)), so pass a coarse estimate for long delays.
 */
export interface DelayEstimate {
  method: 'gcc-phat' | 'phase-slope';
  seconds: number;
  samples: number;
  /** 0..1. GCC-PHAT: normalised height of the whitened correlation peak. Phase slope: mean coherence of the bins used. */
  confidence: number;
}

export interface GccPhatOptions {
  /** Restrict to a band in Hz (e.g. [30, 120] for a subwoofer). Default: the whole spectrum. */
  band?: [number, number];
  /** Also weight each bin by γ²/(1 − γ²), so noisy bins do not vote (default false: plain PHAT). */
  coherenceWeight?: boolean;
  /** Zero-padding factor for the inverse transform before the parabolic fit, a power of two (default 4). */
  interpolation?: number;
  /** Search only lags with |lag| <= this many seconds (default: half a frame). */
  maxSeconds?: number;
}

export interface GccPhatResult extends DelayEstimate {
  /** +1 when the peak is positive, -1 when the measurement is polarity-inverted. */
  polarity: 1 | -1;
}

const MAX_WEIGHT = 1e6;
const cohWeight = (g: number) => Math.min(MAX_WEIGHT, g / Math.max(1e-12, 1 - g));

export function gccPhat(s: CrossSpectra, opts: GccPhatOptions = {}): GccPhatResult {
  const interp = opts.interpolation ?? 4;
  if (interp < 1 || (interp & (interp - 1)) !== 0) throw new Error(`interpolation must be a power of two, got ${interp}`);
  const n = s.size, m = n * interp, half = n / 2;
  const lo = opts.band ? opts.band[0] : 0, hi = opts.band ? opts.band[1] : Infinity;
  const coh = opts.coherenceWeight ? coherence(s) : null;
  const re = new Float64Array(m), im = new Float64Array(m);
  let total = 0;
  for (let k = 1; k < half; k++) { // DC and Nyquist carry no delay information
    const f = k * s.binHz;
    if (f < lo || f > hi) continue;
    const mag = Math.hypot(s.gxyRe[k], s.gxyIm[k]);
    if (!(mag > 0)) continue;
    const w = (coh ? cohWeight(coh[k]) : 1) / mag;
    re[k] = s.gxyRe[k] * w; im[k] = s.gxyIm[k] * w;
    re[m - k] = re[k]; im[m - k] = -im[k];
    total += 2 * mag * w;
  }
  if (total === 0) return { method: 'gcc-phat', seconds: 0, samples: 0, confidence: 0, polarity: 1 };
  new FFT(m).inverse(re, im);
  const maxLag = Math.min(m / 2 - 1, Math.floor((opts.maxSeconds ?? half / s.sampleRate) * s.sampleRate * interp));
  const at = (j: number) => re[((j % m) + m) % m];
  let best = 0, bestVal = -1;
  for (let j = -maxLag; j <= maxLag; j++) { const v = Math.abs(at(j)); if (v > bestVal) { bestVal = v; best = j; } }
  const a = Math.abs(at(best - 1)), b = bestVal, c = Math.abs(at(best + 1));
  const den = a - 2 * b + c;
  const delta = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
  const peak = b - 0.25 * (a - c) * delta;
  const samples = (best + delta) / interp;
  return { method: 'gcc-phat', seconds: samples / s.sampleRate, samples, confidence: Math.min(1, (peak * m) / total), polarity: at(best) >= 0 ? 1 : -1 };
}

export interface PhaseSlopeOptions {
  /** Band in Hz over which to fit, e.g. [30, 120] for a subwoofer or [500, 8000] for mains. */
  band: [number, number];
  /** Coarse delay in seconds removed before unwrapping (e.g. from GCC-PHAT or the impulse-response peak). Default 0. */
  coarseSeconds?: number;
  /** Ignore bins whose coherence is below this (default 0.1). */
  minCoherence?: number;
  /**
   * Known phase intercept in radians (e.g. 0 for a pure delay). Fixing it fits the slope alone, which in a narrow band is
   * several times more precise (slope and intercept are strongly correlated there), but biased if the true intercept differs.
   * Default: fitted.
   */
  phase0?: number;
}

export interface PhaseSlopeResult extends DelayEstimate {
  /** Phase intercept φ0 at 0 Hz in radians, wrapped to (-π, π]: ≈ 0 for a pure delay, ≈ ±π for inverted polarity. */
  phase0: number;
  /** Standard error of the delay from the coherence-based phase variance; optimistic, since Hann bins are correlated. */
  stdErrorSeconds: number;
  /** Number of bins used. */
  bins: number;
}

export function phaseSlopeDelay(s: CrossSpectra, opts: PhaseSlopeOptions): PhaseSlopeResult {
  const coarse = opts.coarseSeconds ?? 0;
  const minCoh = opts.minCoherence ?? 0.1;
  const coh = coherence(s);
  const fs: number[] = [], ph: number[] = [], ws: number[] = [], gs: number[] = [];
  for (let k = 1; k < s.size / 2; k++) {
    const f = k * s.binHz;
    if (f < opts.band[0] || f > opts.band[1] || coh[k] < minCoh) continue;
    const rot = 2 * Math.PI * f * coarse; // multiply Gxy by e^{+i 2π f coarse} to remove the coarse delay
    const r = s.gxyRe[k] * Math.cos(rot) - s.gxyIm[k] * Math.sin(rot);
    const i = s.gxyRe[k] * Math.sin(rot) + s.gxyIm[k] * Math.cos(rot);
    fs.push(f); ph.push(Math.atan2(i, r)); ws.push(cohWeight(coh[k])); gs.push(coh[k]);
  }
  if (fs.length < 2) return { method: 'phase-slope', seconds: coarse, samples: coarse * s.sampleRate, confidence: 0, phase0: 0, stdErrorSeconds: Infinity, bins: fs.length };
  const u = unwrapPhase(ph);
  let sw = 0, sf = 0, sp = 0, sg = 0;
  for (let j = 0; j < fs.length; j++) { sw += ws[j]; sf += ws[j] * fs[j]; sp += ws[j] * u[j]; sg += gs[j]; }
  const fm = sf / sw, pm = sp / sw;
  let sff = 0, sfp = 0;
  for (let j = 0; j < fs.length; j++) { const df = fs[j] - fm; sff += ws[j] * df * df; sfp += ws[j] * df * (u[j] - pm); }
  let slope = sfp / sff, intercept = pm - slope * fm;
  // phase variance per bin ≈ (1 − γ²) / (2 n γ²) = 1 / (2 n w), so var(slope) = 1 / (2 n Σ w (f − f̄)²)
  let stdErrorSeconds = Math.sqrt(1 / (2 * s.frames * sff)) / (2 * Math.PI);
  if (opts.phase0 !== undefined) {
    // pick the 2π branch of the unwrapped phase closest to the free fit, then fit the slope through the fixed intercept
    const shift = opts.phase0 + 2 * Math.PI * Math.round((intercept - opts.phase0) / (2 * Math.PI));
    let swff = 0, swfp = 0;
    for (let j = 0; j < fs.length; j++) { swff += ws[j] * fs[j] * fs[j]; swfp += ws[j] * fs[j] * (u[j] - shift); }
    slope = swfp / swff; intercept = shift;
    stdErrorSeconds = Math.sqrt(1 / (2 * s.frames * swff)) / (2 * Math.PI);
  }
  const seconds = coarse - slope / (2 * Math.PI);
  return { method: 'phase-slope', seconds, samples: seconds * s.sampleRate, confidence: sg / fs.length, phase0: wrapPhase(intercept), stdErrorSeconds, bins: fs.length };
}
