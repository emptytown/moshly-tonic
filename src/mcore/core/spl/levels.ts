/**
 * Sound levels from (weighted) samples: time weightings F and S, Leq / LAeq over a block, running and sliding, and peak levels.
 *
 * Conventions:
 * - Samples are full-scale floats (|x| <= 1 at digital full scale). A level in dBFS here is 10 log10(mean x^2), so a sine of
 *   amplitude 1 reads -3.01 dBFS (an RMS-referenced dBFS would read 0; we use the plain mean-square one throughout).
 * - `calibrationOffsetDb` turns dBFS into dB SPL: dB SPL = dBFS + offset. The user sets it once per input chain with an
 *   acoustic calibrator (`calibrationOffsetFor`). Without a calibration the numbers are relative, not SPL.
 * - Weighting is applied before these functions (`WeightingFilter` in ./weighting): feed A-weighted samples to get LA*, C for LC*.
 * - Accumulators are Float64 with Kahan summation, so an LAeq over hours does not drift. Silence floors at -200 dB.
 */

/** Exponential time constants of IEC 61672-1: Fast 125 ms, Slow 1 s. */
export const TAU_FAST = 0.125;
export const TAU_SLOW = 1;
/** Level reported for zero energy instead of -Infinity. */
export const FLOOR_DB = -200;

/** 10 log10 of a power ratio, floored at FLOOR_DB. */
export function powerToDb(p: number): number { return p > 0 ? Math.max(FLOOR_DB, 10 * Math.log10(p)) : FLOOR_DB; }
/** Inverse of powerToDb. */
export function dbToPower(db: number): number { return 10 ** (db / 10); }
/** dBFS (mean-square) to dB SPL with a calibration offset. */
export function dbfsToSpl(dbfs: number, calibrationOffsetDb: number): number { return dbfs + calibrationOffsetDb; }
/** dB SPL to dBFS (mean-square) with a calibration offset. */
export function splToDbfs(spl: number, calibrationOffsetDb: number): number { return spl - calibrationOffsetDb; }
/**
 * The offset that makes a calibrator read right: measure the calibrator tone (e.g. 94 dB SPL at 1 kHz, Z- or A-weighted, which
 * agree at 1 kHz) as a mean-square level in dBFS, and pass both. offset = reference - measured.
 */
export function calibrationOffsetFor(measuredDbfs: number, referenceSpl = 94): number { return referenceSpl - measuredDbfs; }

/** Mean of x^2 over a block, Float64 with Kahan summation. 0 for an empty block. */
export function meanSquare(x: ArrayLike<number>): number {
  let s = 0, c = 0;
  for (let i = 0; i < x.length; i++) { const y = x[i] * x[i] - c; const t = s + y; c = (t - s) - y; s = t; }
  return x.length ? s / x.length : 0;
}

/** Leq of one block in dB (dBFS when the offset is 0, dB SPL with a calibration offset). Feed A-weighted samples for LAeq. */
export function leqDb(x: ArrayLike<number>, calibrationOffsetDb = 0): number { return powerToDb(meanSquare(x)) + calibrationOffsetDb; }

/** Peak level 20 log10(max |x|) in dB. Feed C-weighted samples for LCpeak. */
export function peakDb(x: ArrayLike<number>, calibrationOffsetDb = 0): number {
  let m = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; }
  return powerToDb(m * m) + calibrationOffsetDb;
}

/** Leq accumulated from the first sample (e.g. LAeq of the whole show so far). Feed blocks in order; Kahan-summed in Float64. */
export class RunningLeq {
  private sum = 0;
  private comp = 0;
  private n = 0;
  constructor(readonly calibrationOffsetDb = 0) {}
  push(x: ArrayLike<number>): void {
    let s = this.sum, c = this.comp;
    for (let i = 0; i < x.length; i++) { const y = x[i] * x[i] - c; const t = s + y; c = (t - s) - y; s = t; }
    this.sum = s; this.comp = c; this.n += x.length;
  }
  /** Samples seen so far. */
  get samples(): number { return this.n; }
  /** Mean square so far (0 before any sample). */
  meanSquare(): number { return this.n ? this.sum / this.n : 0; }
  leqDb(): number { return powerToDb(this.meanSquare()) + this.calibrationOffsetDb; }
  reset(): void { this.sum = 0; this.comp = 0; this.n = 0; }
}

/**
 * Leq over a sliding window made of the last `slots` blocks (e.g. 900 one-second blocks for LAeq,15min). Push one block per
 * slot; blocks may differ in length (each is weighted by its sample count). Before the window is full it covers what was pushed.
 */
export class SlidingLeq {
  private readonly sums: Float64Array;
  private readonly counts: Float64Array;
  private head = 0;
  private filled = 0;
  constructor(readonly slots: number, readonly calibrationOffsetDb = 0) {
    if (!(slots >= 1) || !Number.isInteger(slots)) throw new RangeError(`slots must be a positive integer, got ${slots}`);
    this.sums = new Float64Array(slots);
    this.counts = new Float64Array(slots);
  }
  push(x: ArrayLike<number>): void {
    this.sums[this.head] = meanSquare(x) * x.length;
    this.counts[this.head] = x.length;
    this.head = (this.head + 1) % this.slots;
    if (this.filled < this.slots) this.filled++;
  }
  /** Mean square over the window (summed afresh each call: no drift from adding and subtracting). */
  meanSquare(): number {
    let s = 0, n = 0;
    for (let i = 0; i < this.slots; i++) { s += this.sums[i]; n += this.counts[i]; }
    return n ? s / n : 0;
  }
  leqDb(): number { return powerToDb(this.meanSquare()) + this.calibrationOffsetDb; }
  /** True once `slots` blocks have been pushed. */
  get full(): boolean { return this.filled === this.slots; }
}

/**
 * Exponential time weighting of the squared signal: y' = (x^2 - y) / tau, discretised as y[n] = y[n-1] + a (x[n]^2 - y[n-1])
 * with a = 1 - exp(-1 / (fs tau)) (exact for a held input). TAU_FAST gives L*F, TAU_SLOW gives L*S. Keeps its state across
 * blocks and tracks the maximum (e.g. LAFmax).
 */
export class TimeWeighting {
  private y = 0;
  private max = 0;
  private readonly a: number;
  constructor(readonly sampleRate: number, readonly tau: number = TAU_FAST, readonly calibrationOffsetDb = 0) {
    if (!(sampleRate > 0) || !(tau > 0)) throw new RangeError('sample rate and tau must be positive');
    this.a = 1 - Math.exp(-1 / (sampleRate * tau));
  }
  /** Run a block. Writes the time-weighted mean square per sample into `out` when given. Returns the level at the block end. */
  process(x: ArrayLike<number>, out?: Float64Array): number {
    let y = this.y, m = this.max;
    const a = this.a;
    for (let i = 0; i < x.length; i++) {
      y += a * (x[i] * x[i] - y);
      if (y > m) m = y;
      if (out) out[i] = y;
    }
    this.y = y; this.max = m;
    return this.levelDb();
  }
  /** Current time-weighted level in dB. */
  levelDb(): number { return powerToDb(this.y) + this.calibrationOffsetDb; }
  /** Highest time-weighted level since the start or the last reset. */
  maxDb(): number { return powerToDb(this.max) + this.calibrationOffsetDb; }
  reset(): void { this.y = 0; this.max = 0; }
}
