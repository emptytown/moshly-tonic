/**
 * Two-source alignment of the Tonic engine (LINEOUT ALIGN). Pure maths on measured transfer functions.
 *
 * Inputs are three dual-channel measurements against the same reference (the signal that feeds both sources):
 *   A   = source A alone, B = source B alone, AB = both together (the real acoustic sum at the microphone).
 * At a frequency f each one is a complex number H = |H|·e^(jφ); the steady-state pressure it produces for a reference
 * tone cos(2πft) is |H|·cos(2πft + φ). That is exact for a linear system, so the waveforms drawn from A, B and AB are the
 * measured responses at f, not a simulation.
 *
 * A delay τ added to a source multiplies its H by e^(−j2πfτ) (exact: it is what a digital delay does). A polarity inversion
 * multiplies it by −1. Everything here is relative to a time origin (usually the earliest arrival) so that the phase of each
 * source stays readable; the origin is common to all sources and never changes their relationship.
 */
import { arrival, band, type BandValue, type TransferResult } from './measure';

const TAU = 2 * Math.PI;

/** Wraps an angle in radians to (−π, π]. */
export function wrapPi(x: number): number {
  const y = x - TAU * Math.floor((x + Math.PI) / TAU);
  return y === -Math.PI ? Math.PI : y;
}
export const toDeg = (rad: number) => (rad * 180) / Math.PI;

export interface SourceState {
  /** Delay added to the source since it was measured, seconds. */
  delay?: number;
  /** −1 if its polarity has been inverted since it was measured. */
  polarity?: 1 | -1;
}

export interface PairOptions {
  /** Band width as a fraction of an octave (default 24). */
  fraction?: number;
  /** Common time origin in seconds after the reference (default 0). */
  origin?: number;
  a?: SourceState;
  b?: SourceState;
}

export type Interaction = 'reinforcing' | 'partial' | 'cancelling';

export interface PairReading {
  f: number;
  a: BandValue;
  b: BandValue;
  /** Predicted complex sum of A and B (from the two separate measurements). */
  sum: { re: number; im: number; mag: number; phase: number };
  /** ∠B − ∠A in degrees, (−180, 180]. Positive: B leads A. */
  phaseDiffDeg: number;
  /** Phase difference expressed as time, ms: how much later B's wave is than A's at this frequency, within ±half a period. */
  phaseDiffMs: number;
  /** |A+B| / (|A|+|B|) in dB: 0 = perfect summation, very negative = cancellation. */
  summationDb: number;
  /** |A+B| / max(|A|,|B|) in dB: below 0, the pair is quieter than the louder source alone. */
  gainDb: number;
  interaction: Interaction;
  /** The lower of the two band coherences. */
  coherence: number;
}

/** Reads both sources at frequency f, with any delay or polarity change applied since they were measured. */
export function readPair(A: TransferResult, B: TransferResult, f: number, opts: PairOptions = {}): PairReading {
  const a = source(A, f, opts.a, opts);
  const b = source(B, f, opts.b, opts);
  const re = a.re + b.re, im = a.im + b.im, mag = Math.hypot(re, im);
  const d = wrapPi(b.phase - a.phase);
  const arith = a.mag + b.mag, louder = Math.max(a.mag, b.mag);
  return {
    f, a, b,
    sum: { re, im, mag, phase: Math.atan2(im, re) },
    phaseDiffDeg: toDeg(d),
    phaseDiffMs: (-d / (TAU * f)) * 1000,
    summationDb: arith > 0 ? db(mag / arith) : -Infinity,
    gainDb: louder > 0 ? db(mag / louder) : -Infinity,
    interaction: interaction(mag, a.mag, b.mag),
    coherence: Math.min(a.coherence, b.coherence),
  };
}

/** One measurement (e.g. the measured sum AB) at f, on the same time origin. */
export function readOne(R: TransferResult, f: number, opts: { fraction?: number; origin?: number } & SourceState = {}): BandValue {
  return source(R, f, opts, opts);
}

function source(R: TransferResult, f: number, st: SourceState | undefined, opts: { fraction?: number; origin?: number }): BandValue {
  const v = band(R, f, { fraction: opts.fraction ?? 24, delay: (st?.delay ?? 0) - (opts.origin ?? 0) });
  if ((st?.polarity ?? 1) === 1) return v;
  return { ...v, re: -v.re, im: -v.im, phase: wrapPi(v.phase + Math.PI) };
}

/**
 * Reinforcing: the sum is within 1.2 dB of perfect addition (phase difference under ~60° for equal levels).
 * Cancelling: the sum is quieter than the louder source alone (over ~120° for equal levels). Partial in between.
 */
export function interaction(sumMag: number, aMag: number, bMag: number): Interaction {
  if (sumMag >= 0.87 * (aMag + bMag)) return 'reinforcing';
  if (sumMag < Math.max(aMag, bMag)) return 'cancelling';
  return 'partial';
}

/** Steady-state pressure of a measured response at f, for times t (seconds after the origin): |H|·cos(2πft + φ). */
export function steadyState(mag: number, phase: number, f: number, t: ArrayLike<number>): Float64Array {
  const out = new Float64Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = mag * Math.cos(TAU * f * t[i] + phase);
  return out;
}

export interface AlignOptions {
  /** Band in which the two sources must work together, Hz (e.g. 30–120 for two subwoofers). */
  fmin: number;
  fmax: number;
  /** Largest relative delay searched, seconds (default 30 ms). */
  maxDelay?: number;
  /** Search step, seconds (default 0.01 ms). */
  step?: number;
  /** Current state of the sources (delays/polarity applied since they were measured). */
  a?: SourceState;
  b?: SourceState;
  /** Also try inverting the polarity of B (default true). */
  tryPolarity?: boolean;
}

export interface AlignRecommendation {
  /** Arrival time of each source (impulse-response envelope peak in the band), seconds after the reference, as measured. */
  arrivalA: number;
  arrivalB: number;
  /** Change to make now, seconds: positive = add this much delay to B, negative = add it to A. */
  change: number;
  /** True when the best result needs B's polarity inverted (relative to its current state). */
  invertB: boolean;
  /** Coherence-weighted summation over the band, dB re perfect addition: now and after the change. */
  beforeDb: number;
  afterDb: number;
  /** Coherence-weighted mean of min(γA, γB) over the band. */
  coherence: number;
}

/**
 * Best relative delay (and polarity) of B against A over a band: maximises the coherence-weighted summation
 * Σ w·|A + p·B·e^(−jωτ)|² / Σ w·(|A|+|B|)². Several delays can sum almost equally well (one period apart); among those within
 * 0.25 dB of the best, the one closest to aligning the arrivals wins, which keeps the impulses together too.
 */
export function recommendAlignment(A: TransferResult, B: TransferResult, opts: AlignOptions): AlignRecommendation {
  if (A.sampleRate !== B.sampleRate || A.fftSize !== B.fftSize) throw new Error('Both measurements need the same sample rate and FFT size');
  const arrA = arrival(A, { fmin: opts.fmin, fmax: opts.fmax }).seconds;
  const arrB = arrival(B, { fmin: opts.fmin, fmax: opts.fmax }).seconds;
  const origin = Math.min(arrA, arrB);

  // Per-bin responses on the common origin, in the band.
  const lo = Math.max(1, Math.ceil(opts.fmin / A.binHz)), hi = Math.min(A.gxx.length - 1, Math.floor(opts.fmax / A.binHz));
  const n = Math.max(0, hi - lo + 1);
  const w = new Float64Array(n), om = new Float64Array(n), ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  let cohSum = 0;
  for (let i = 0; i < n; i++) {
    const k = lo + i, f = k * A.binHz;
    const ha = binH(A, k, (opts.a?.delay ?? 0) - origin), hb = binH(B, k, (opts.b?.delay ?? 0) - origin);
    const pb = opts.b?.polarity ?? 1, pa = opts.a?.polarity ?? 1;
    ar[i] = pa * ha.re; ai[i] = pa * ha.im; br[i] = pb * hb.re; bi[i] = pb * hb.im;
    const c = Math.min(ha.coh, hb.coh);
    w[i] = c; om[i] = TAU * f; cohSum += c;
  }
  const score = (tau: number, p: number) => {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      if (w[i] === 0) continue;
      const c = Math.cos(-om[i] * tau), s = Math.sin(-om[i] * tau);
      const rr = ar[i] + p * (br[i] * c - bi[i] * s), ii = ai[i] + p * (br[i] * s + bi[i] * c);
      const am = Math.hypot(ar[i], ai[i]) + Math.hypot(br[i], bi[i]);
      num += w[i] * (rr * rr + ii * ii); den += w[i] * am * am;
    }
    return den > 0 ? num / den : 0;
  };

  const maxDelay = opts.maxDelay ?? 0.03, step = opts.step ?? 1e-5;
  const target = arrA + (opts.a?.delay ?? 0) - (arrB + (opts.b?.delay ?? 0)); // change that lines up the arrivals
  const steps = Math.round(maxDelay / step);
  let best = { tau: 0, p: 1, s: -1 };
  const peaks: { tau: number; p: number; s: number }[] = [];
  for (const p of opts.tryPolarity === false ? [1] : [1, -1]) {
    let prev2 = -1, prev = -1;
    for (let j = -steps; j <= steps + 1; j++) {
      const s = j <= steps ? score(j * step, p) : -1;
      if (j > -steps && prev >= prev2 && prev > s) peaks.push({ tau: (j - 1) * step, p, s: prev });
      if (j <= steps && s > best.s) best = { tau: j * step, p, s };
      prev2 = prev; prev = s;
    }
  }
  const near = peaks.filter((q) => db2(q.s) >= db2(best.s) - 0.25);
  // Prefer keeping the polarity, then the delay closest to the arrival match.
  near.sort((x, y) => (y.p - x.p) || Math.abs(x.tau - target) - Math.abs(y.tau - target));
  const pick = near[0] ?? best;

  return {
    arrivalA: arrA, arrivalB: arrB,
    change: pick.tau, invertB: pick.p === -1,
    beforeDb: db2(score(0, 1)), afterDb: db2(pick.s),
    coherence: n > 0 ? cohSum / n : 0,
  };
}

export interface Cancellation {
  /** Frequency of the deepest point, Hz. */
  f: number;
  /** Band where the pair is quieter than the louder source alone. */
  from: number;
  to: number;
  /** Depth at f, dB re the louder source alone. */
  depthDb: number;
  /** 'measured' from the real sum AB, 'predicted' from A and B when no sum was measured. */
  basis: 'measured' | 'predicted';
}

/**
 * Bands where the two sources cancel: the sum is at least `thresholdDb` below the louder source alone. Uses the measured sum
 * when there is one (ground truth), otherwise predicts it from A and B. Only frequencies where A and B were measured with
 * coherence ≥ 0.5 are judged (a notch in the sum itself has low coherence, which is expected).
 */
export function findCancellations(A: TransferResult, B: TransferResult, AB: TransferResult | null, opts: { fmin: number; fmax: number; thresholdDb?: number; origin?: number; a?: SourceState; b?: SourceState }): Cancellation[] {
  const th = opts.thresholdDb ?? -6, origin = opts.origin ?? 0;
  const out: Cancellation[] = [];
  let run: Cancellation | null = null;
  for (let f = opts.fmin; f <= opts.fmax * 1.0001; f *= 2 ** (1 / 48)) {
    const p = readPair(A, B, f, { fraction: 24, origin, a: opts.a, b: opts.b });
    const louder = Math.max(p.a.mag, p.b.mag);
    const ok = p.coherence >= 0.5 && louder > 0;
    const sumMag = AB ? readOne(AB, f, { fraction: 24, origin }).mag : p.sum.mag;
    const depth = ok ? db(sumMag / louder) : 0;
    if (ok && depth <= th) {
      if (!run) run = { f, from: f, to: f, depthDb: depth, basis: AB ? 'measured' : 'predicted' };
      run.to = f;
      if (depth < run.depthDb) { run.depthDb = depth; run.f = f; }
    } else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  return out;
}

/** 'high' (γ² ≥ 0.9), 'medium' (≥ 0.7) or 'low'. A handful of frames always reads low: coherence needs averaging to mean anything. */
export function confidence(coherence: number, frames: number): 'high' | 'medium' | 'low' {
  if (frames < 8) return 'low';
  return coherence >= 0.9 ? 'high' : coherence >= 0.7 ? 'medium' : 'low';
}

function binH(R: TransferResult, k: number, delay: number): { re: number; im: number; coh: number } {
  const gxx = R.gxx[k];
  if (!(gxx > 0)) return { re: 0, im: 0, coh: 0 };
  const ang = -TAU * k * R.binHz * (delay + R.compensation), c = Math.cos(ang), s = Math.sin(ang);
  const gr = R.gxyRe[k] * c - R.gxyIm[k] * s, gi = R.gxyRe[k] * s + R.gxyIm[k] * c;
  const d = gxx * R.gyy[k];
  return { re: gr / gxx, im: gi / gxx, coh: d > 0 ? Math.min(1, (gr * gr + gi * gi) / d) : 0 };
}

const db = (x: number) => 20 * Math.log10(x);
const db2 = (x: number) => 10 * Math.log10(Math.max(x, 1e-30));
