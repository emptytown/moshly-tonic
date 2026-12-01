import { describe, expect, it } from 'vitest';
import { RunningLeq, SlidingLeq, TAU_FAST, TAU_SLOW, TimeWeighting, calibrationOffsetFor, dbToPower, dbfsToSpl, leqDb, meanSquare, peakDb, powerToDb, splToDbfs, FLOOR_DB } from '../../src/mcore/core/spl/levels';
import { WeightingFilter } from '../../src/mcore/core/spl/weighting';

const FS = 48000;
const sine = (f: number, amp: number, secs: number, fs = FS) => Float64Array.from({ length: Math.round(secs * fs) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / fs));
const HALF_DB = 10 * Math.log10(0.5); // -3.0103

describe('Leq and calibration', () => {
  it('a 1 kHz sine of amplitude 1 has Leq = -3.01 dBFS; with offset 94 + 3.01 it reads 94 dB', () => {
    const x = sine(1000, 1, 1);
    expect(leqDb(x)).toBeCloseTo(HALF_DB, 6);
    expect(leqDb(x, 94 - HALF_DB)).toBeCloseTo(94, 6);
    expect(calibrationOffsetFor(leqDb(x), 94)).toBeCloseTo(94 + 3.0103, 4);
  });
  it('A-weighting leaves a 1 kHz sine at its level (LAeq = Leq at 1 kHz)', () => {
    const y = new WeightingFilter('A', FS).process(sine(1000, 0.1, 3)) as Float64Array;
    expect(leqDb(y.subarray(FS))).toBeCloseTo(20 * Math.log10(0.1) + HALF_DB, 2);
  });
  it('-20 dB amplitude gives -20 dB level; silence floors; conversions are inverses', () => {
    expect(leqDb(sine(250, 0.1, 1)) - leqDb(sine(250, 1, 1))).toBeCloseTo(-20, 6);
    expect(leqDb(new Float64Array(100))).toBe(FLOOR_DB);
    expect(meanSquare([])).toBe(0);
    expect(powerToDb(dbToPower(-37.5))).toBeCloseTo(-37.5, 12);
    expect(splToDbfs(dbfsToSpl(-23, 110), 110)).toBe(-23);
  });
  it('peak: amplitude 1 reads 0 dB peak, LCpeak of a C-weighted 1 kHz sine of amplitude 0.5 is -6.02 dB', () => {
    expect(peakDb(sine(1000, 1, 0.1))).toBeCloseTo(0, 3);
    const y = new WeightingFilter('C', FS).process(sine(1000, 0.5, 1)) as Float64Array;
    expect(peakDb(y.subarray(FS / 2))).toBeCloseTo(-6.02, 1);
    expect(peakDb([0, -0.25, 0.1], 100)).toBeCloseTo(100 - 12.04, 2);
  });
});

describe('running and sliding Leq', () => {
  it('running Leq over blocks equals Leq of the concatenation (energy mean, not mean of dB)', () => {
    const a = sine(1000, 1, 1), b = sine(1000, 0.1, 1);
    const r = new RunningLeq();
    r.push(a); r.push(b);
    expect(r.samples).toBe(2 * FS);
    expect(r.leqDb()).toBeCloseTo(10 * Math.log10((0.5 + 0.005) / 2), 6); // -5.97 dB, not the -13.0 a dB average would say
    r.reset(); expect(r.leqDb()).toBe(FLOOR_DB);
  });
  it('Kahan accumulation does not drift: 10^7 equal samples give exactly the block level', () => {
    const r = new RunningLeq(0); const blk = new Float64Array(10000).fill(0.1);
    for (let i = 0; i < 1000; i++) r.push(blk);
    expect(Math.abs(r.leqDb() - -20)).toBeLessThan(1e-9);
  });
  it('sliding Leq forgets blocks older than its window', () => {
    const s = new SlidingLeq(3, 0);
    s.push(new Float64Array(10).fill(1)); expect(s.full).toBe(false); expect(s.leqDb()).toBeCloseTo(0, 9);
    for (let i = 0; i < 3; i++) s.push(new Float64Array(10).fill(0.1));
    expect(s.full).toBe(true);
    expect(s.leqDb()).toBeCloseTo(-20, 9);
    expect(() => new SlidingLeq(0)).toThrow();
  });
});

describe('time weightings F and S', () => {
  it('a steady 1 kHz sine settles at its Leq on F and S', () => {
    const x = sine(1000, 1, 6);
    const f = new TimeWeighting(FS, TAU_FAST), s = new TimeWeighting(FS, TAU_SLOW);
    expect(f.process(x)).toBeCloseTo(HALF_DB, 1);
    expect(s.process(x)).toBeCloseTo(HALF_DB, 1);
  });
  it('a step onset rises with the time constant: after tau the level is 10 log10(1 - 1/e) = -1.99 dB below final', () => {
    const dc = new Float64Array(FS).fill(1);
    for (const tau of [TAU_FAST, TAU_SLOW]) {
      const tw = new TimeWeighting(FS, tau); const out = new Float64Array(FS);
      tw.process(dc, out);
      expect(10 * Math.log10(out[Math.round(tau * FS) - 1])).toBeCloseTo(10 * Math.log10(1 - Math.exp(-1)), 3);
    }
  });
  it('decay after the signal stops: F falls 34.7 dB/s (10 log10(e)/0.125), S 4.3 dB/s; max holds the peak', () => {
    const tw = new TimeWeighting(FS, TAU_FAST, 100);
    tw.process(new Float64Array(FS).fill(1));
    const top = tw.levelDb();
    tw.process(new Float64Array(FS / 10));
    expect(top - tw.levelDb()).toBeCloseTo(10 * Math.log10(Math.E) / TAU_FAST / 10, 2);
    expect(tw.maxDb()).toBeCloseTo(100 + 10 * Math.log10(1 - Math.exp(-8)), 6); // 1 s of input = 8 tau: 0.0015 dB short of final
    const ts = new TimeWeighting(FS, TAU_SLOW); ts.process(new Float64Array(5 * FS).fill(1)); const t0 = ts.levelDb(); ts.process(new Float64Array(FS));
    expect(t0 - ts.levelDb()).toBeCloseTo(4.343, 2);
    expect(() => new TimeWeighting(0)).toThrow();
  });
  it('block-wise processing equals one call', () => {
    const x = sine(440, 0.3, 0.5);
    const a = new TimeWeighting(FS); a.process(x);
    const b = new TimeWeighting(FS); b.process(x.subarray(0, 777)); b.process(x.subarray(777));
    expect(b.levelDb()).toBe(a.levelDb());
  });
});
