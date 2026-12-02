/**
 * MCore bridge for Hz: a sound level meter on the lines of IEC 61672-1 (not certified). Feed it the new samples of each block in
 * order; it keeps the state of the filters and averages between blocks.
 *   LAF / LAS   A-weighted, Fast (125 ms) and Slow (1 s) exponential time weighting, with their maxima
 *   LAeq        A-weighted equivalent level since reset (energy mean)
 *   LCpeak      C-weighted peak since reset (the figure noise rules cap, e.g. 135-140 dB(C))
 *   true peak   dBTP of the unweighted signal since reset (4x oversampled), for clipping checks
 * Levels are dBFS plus `calibrationDb` (from calibrationOffsetFor with a 94 dB calibrator); without calibration they are
 * relative, and `calibrated` says so.
 */
import { WeightingFilter } from '../../core/spl/weighting';
import { RunningLeq, TimeWeighting, TAU_FAST, TAU_SLOW, powerToDb } from '../../core/spl/levels';
import { truePeakDb } from '../../core/loudness';

export interface HzLevels {
  laf: number; lafMax: number; las: number; lasMax: number;
  laeq: number; lcpeak: number; truePeak: number;
  /** Seconds measured since reset. */
  seconds: number;
  calibrated: boolean;
}

export class HzMeter {
  private a: WeightingFilter; private c: WeightingFilter;
  private fast: TimeWeighting; private slow: TimeWeighting; private leq: RunningLeq;
  private cPeak = 0; private tp = -Infinity; private n = 0;
  private bufA = new Float64Array(0); private bufC = new Float64Array(0);

  constructor(readonly sampleRate: number, readonly calibrationDb = 0, readonly isCalibrated = false) {
    this.a = new WeightingFilter('A', sampleRate); this.c = new WeightingFilter('C', sampleRate);
    this.fast = new TimeWeighting(sampleRate, TAU_FAST, calibrationDb); this.slow = new TimeWeighting(sampleRate, TAU_SLOW, calibrationDb);
    this.leq = new RunningLeq(calibrationDb);
  }

  /** Process the samples that arrived since the last call (in order, no overlap). */
  push(x: Float32Array): void {
    if (!x.length) return;
    if (this.bufA.length < x.length) { this.bufA = new Float64Array(x.length); this.bufC = new Float64Array(x.length); }
    const a = this.bufA.subarray(0, x.length), c = this.bufC.subarray(0, x.length);
    this.a.process(x, a); this.c.process(x, c);
    this.fast.process(a); this.slow.process(a); this.leq.push(a);
    for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > this.cPeak) this.cPeak = v; }
    this.tp = Math.max(this.tp, truePeakDb(x) + this.calibrationDb);
    this.n += x.length;
  }

  read(): HzLevels {
    return {
      laf: this.fast.levelDb(), lafMax: this.fast.maxDb(), las: this.slow.levelDb(), lasMax: this.slow.maxDb(),
      laeq: this.leq.leqDb(), lcpeak: powerToDb(this.cPeak * this.cPeak) + this.calibrationDb, truePeak: this.tp,
      seconds: this.n / this.sampleRate, calibrated: this.isCalibrated,
    };
  }

  reset(): void { this.a.reset(); this.c.reset(); this.fast.reset(); this.slow.reset(); this.leq.reset(); this.cPeak = 0; this.tp = -Infinity; this.n = 0; }
}
