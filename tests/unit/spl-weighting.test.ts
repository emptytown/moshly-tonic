import { describe, expect, it } from 'vitest';
import { WeightingFilter, analyticWeightingDb, analyticWeightingPower, applyWeighting } from '@emptytown/mcore/core';

/** Nominal 1/3-octave centres 10 Hz .. 20 kHz; the exact base-10 centre is 10^(n/10) with n = 10 .. 43. */
const NOMINAL = [10, 12.5, 16, 20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];
const exact = (i: number) => 10 ** ((10 + i) / 10);

/**
 * Tolerance used: the IEC 61672-1:2013 Class 1 acceptance limits (upper, lower, dB) for the weighting, as transcribed from
 * secondary sources (the standard is paid and we could not check its text this session). They are applied here only to the
 * DIFFERENCE between our digital filter and the analytic curve, which is a test of the implementation, not of a meter.
 * We make no Class 1 or Class 2 claim: that needs the full IEC 61672-2 pattern evaluation with a microphone.
 * Up to 10 kHz the test also enforces our own much tighter regression bound (|error| <= 0.9 dB).
 */
const CLASS1: Record<number, [number, number]> = {
  10: [3.5, -Infinity], 12.5: [3.0, -Infinity], 16: [2.5, -4.5], 20: [2.5, -2.5], 25: [2.5, -2.0], 31.5: [2.0, -2.0], 40: [1.5, -1.5], 50: [1.5, -1.5],
  63: [1.5, -1.5], 80: [1.5, -1.5], 100: [1.5, -1.5], 125: [1.5, -1.5], 160: [1.5, -1.5], 200: [1.5, -1.5], 250: [1.4, -1.4], 315: [1.4, -1.4], 400: [1.4, -1.4],
  500: [1.4, -1.4], 630: [1.4, -1.4], 800: [1.4, -1.4], 1000: [1.1, -1.1], 1250: [1.4, -1.4], 1600: [1.6, -1.6], 2000: [1.6, -1.6], 2500: [1.6, -1.6],
  3150: [1.6, -1.6], 4000: [1.6, -1.6], 5000: [2.1, -2.1], 6300: [2.1, -2.6], 8000: [2.1, -3.1], 10000: [2.6, -3.6], 12500: [3.0, -6.0], 16000: [3.5, -17.0], 20000: [4.0, -Infinity],
};

describe('analytic A and C curves (Rimell et al. 2015 / IEC 61672-1 analogue design)', () => {
  it('A(1 kHz) = 0 dB, A(100 Hz) = -19.1 dB, C(31.5 Hz) = -3.0 dB, C(1 kHz) = 0 dB', () => {
    expect(analyticWeightingDb('A', 1000)).toBeCloseTo(0, 12);
    expect(analyticWeightingDb('C', 1000)).toBeCloseTo(0, 12);
    expect(analyticWeightingDb('A', 100)).toBeCloseTo(-19.1, 1); // -19.145
    expect(analyticWeightingDb('C', 31.5)).toBeCloseTo(-3.0, 1); // -3.031
  });
  it('matches the published table values to 0.1 dB at the exact centres', () => {
    const tableA: Record<number, number> = { 10: -70.4, 31.5: -39.4, 63: -26.2, 125: -16.1, 250: -8.6, 500: -3.2, 2000: 1.2, 4000: 1.0, 8000: -1.1, 16000: -6.6 };
    const tableC: Record<number, number> = { 10: -14.3, 63: -0.8, 125: -0.2, 4000: -0.8, 8000: -3.0, 16000: -8.5 };
    for (const [f, v] of Object.entries(tableA)) expect(Math.abs(analyticWeightingDb('A', exact(NOMINAL.indexOf(+f))) - v)).toBeLessThanOrEqual(0.1);
    for (const [f, v] of Object.entries(tableC)) expect(Math.abs(analyticWeightingDb('C', exact(NOMINAL.indexOf(+f))) - v)).toBeLessThanOrEqual(0.1);
  });
  it('Z is flat and power is the square of the magnitude', () => {
    expect(analyticWeightingDb('Z', 37)).toBe(0);
    expect(10 * Math.log10(analyticWeightingPower('A', 250))).toBeCloseTo(analyticWeightingDb('A', 250), 10);
  });
});

describe('digital A and C filters vs the analytic curves', () => {
  for (const fs of [44100, 48000]) for (const w of ['A', 'C'] as const) {
    it(`${w} at ${fs} Hz: within the Class 1 limits 10 Hz-20 kHz and within 0.05 dB up to 10 kHz`, () => {
      const f = new WeightingFilter(w, fs);
      expect(f.responseDb(1000)).toBeCloseTo(0, 10);
      let worst = 0;
      NOMINAL.forEach((nom, i) => {
        const fc = exact(i);
        const err = f.responseDb(fc) - analyticWeightingDb(w, fc);
        const [up, lo] = CLASS1[nom];
        expect(err, `${nom} Hz`).toBeLessThanOrEqual(up);
        expect(err, `${nom} Hz`).toBeGreaterThanOrEqual(lo);
        if (fc <= 10000) { expect(Math.abs(err), `${nom} Hz`).toBeLessThanOrEqual(0.9); worst = Math.max(worst, Math.abs(err)); }
      });
      // MCore 1.2 replaced the bilinear f4 section with a magnitude-matched one: the 0.85 dB (44.1 kHz) / 0.70 dB (48 kHz) error at
      // 8 kHz that this test used to pin is gone (MCore checks the curves against IEC 61672-1 Table 3 itself).
      expect(worst).toBeLessThan(0.05);
    });
  }

  it('the time-domain filter agrees with its own response: a 100 Hz sine through A loses about 19.1 dB', () => {
    const fs = 48000, n = fs * 2;
    const x = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 100 * i) / fs));
    const y = applyWeighting('A', x, fs);
    let s = 0; for (let i = fs; i < n; i++) s += y[i] * y[i]; // skip the first second (transient)
    const gainDb = 10 * Math.log10(s / (n - fs) / 0.5);
    expect(gainDb).toBeCloseTo(new WeightingFilter('A', fs).responseDb(100), 2);
    expect(Math.abs(gainDb - analyticWeightingDb('A', 100))).toBeLessThan(0.05); // -19.176 vs -19.145 analytic
  });

  it('streaming in blocks gives the same samples as one call; reset restores a fresh filter', () => {
    const fs = 44100, x = Float64Array.from({ length: 5000 }, (_, i) => Math.sin(i * 0.37) + 0.3 * Math.sin(i * 0.011));
    const once = applyWeighting('C', x, fs);
    const f = new WeightingFilter('C', fs);
    const parts = [f.process(x.subarray(0, 1234)), f.process(x.subarray(1234, 4000)), f.process(x.subarray(4000))];
    const joined = Float64Array.from(parts.flatMap((p) => Array.from(p)));
    for (let i = 0; i < x.length; i++) expect(joined[i]).toBe(once[i]);
    f.reset();
    expect(f.process(x)[100]).toBe(once[100]);
  });

  it('works at low sample rates (pole above Nyquist mapped without pre-warp) and Z passes samples through', () => {
    const f = new WeightingFilter('A', 16000);
    for (const fc of [31.5, 100, 1000, 4000]) expect(Math.abs(f.responseDb(fc) - analyticWeightingDb('A', fc))).toBeLessThan(1.5);
    expect(Array.from(applyWeighting('Z', [0.1, -0.5, 1], 48000))).toEqual([0.1, -0.5, 1]);
    expect(() => new WeightingFilter('A', 0)).toThrow();
  });
});
