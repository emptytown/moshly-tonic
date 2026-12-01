import { describe, expect, it } from 'vitest';
import { cutNeeded, effectOfCut, effectOfCuts, maxDropOf, planCuts } from '../../src/mcore/core/spl/advice';

describe('effectOfCut: dL = 10 log10(1 - p (1 - 10^(-g/10)))', () => {
  it('known values', () => {
    expect(effectOfCut(1, 6)).toBeCloseTo(-6, 12); // the whole spectrum in one band: the cut is the master fader
    expect(effectOfCut(0.5, Infinity)).toBeCloseTo(-3.0103, 4); // muting half the energy
    expect(effectOfCut(0.5, 3)).toBeCloseTo(10 * Math.log10(1 - 0.5 * (1 - 10 ** -0.3)), 12); // -1.76
    expect(effectOfCut(0, 20)).toBe(0);
    expect(effectOfCut(0.3, 0)).toBe(0);
    expect(effectOfCut(1, Infinity)).toBe(-Infinity);
  });
  it('a boost (g < 0) raises the level; monotone in p and g', () => {
    expect(effectOfCut(0.2, -6)).toBeGreaterThan(0);
    for (const g of [1, 3, 6, 12]) expect(effectOfCut(0.4, g)).toBeLessThan(effectOfCut(0.2, g));
    for (const p of [0.1, 0.5, 0.9]) expect(effectOfCut(p, 6)).toBeLessThan(effectOfCut(p, 3));
  });
  it('rejects bad input', () => {
    expect(() => effectOfCut(-0.1, 3)).toThrow(RangeError);
    expect(() => effectOfCut(1.1, 3)).toThrow(RangeError);
    expect(() => effectOfCut(0.5, NaN)).toThrow(RangeError);
    expect(() => maxDropOf(2)).toThrow(RangeError);
  });
});

describe('cutNeeded: inverse of effectOfCut', () => {
  it('round-trips over a grid of shares and targets', () => {
    for (const p of [0.05, 0.2, 0.5, 0.8, 1]) for (const d of [0.1, 0.5, 1, 2, 3, 6]) {
      const g = cutNeeded(p, d);
      if (d < maxDropOf(p)) { expect(g).toBeGreaterThan(0); expect(effectOfCut(p, g)).toBeCloseTo(-d, 9); }
      else expect(g).toBe(Infinity);
    }
  });
  it('target 0 or negative needs no cut; p = 1 needs exactly the target', () => {
    expect(cutNeeded(0.3, 0)).toBe(0);
    expect(cutNeeded(0.3, -2)).toBe(0);
    expect(cutNeeded(1, 4.5)).toBeCloseTo(4.5, 12);
  });
  it('impossible: a band of share 0.2 can give at most 0.97 dB, so 1 dB is Infinity', () => {
    expect(maxDropOf(0.2)).toBeCloseTo(0.9691, 4);
    expect(cutNeeded(0.2, 1)).toBe(Infinity);
    expect(cutNeeded(0.2, maxDropOf(0.2))).toBeGreaterThan(100); // only muting would do (Infinity, or a huge g after rounding)
    expect(cutNeeded(0.2, maxDropOf(0.2) + 1e-9)).toBe(Infinity);
    expect(cutNeeded(0, 0.01)).toBe(Infinity);
    expect(maxDropOf(1)).toBe(Infinity);
  });
});

describe('planCuts: greedy from the largest A-weighted contributor', () => {
  it('target 0: no cuts, reached', () => {
    expect(planCuts([0.5, 0.5], 0, 6)).toEqual({ cuts: [], dropDb: 0, reached: true });
  });
  it('one dominant band takes the whole cut alone', () => {
    const plan = planCuts([0.02, 0.9, 0.05, 0.03], 3, 12);
    expect(plan.cuts.length).toBe(1);
    expect(plan.cuts[0].band).toBe(1);
    expect(plan.cuts[0].cutDb).toBeCloseTo(cutNeeded(0.9, 3), 9); // 3.5 dB
    expect(plan.dropDb).toBeCloseTo(3, 9);
    expect(plan.reached).toBe(true);
    expect(plan.cuts[0].aloneDb).toBeCloseTo(-3, 9);
  });
  it('flat spectrum of 31 bands, 3 dB target, 6 dB cap: 20 bands at 6 dB and one partial cut (fewest possible)', () => {
    const plan = planCuts(new Array(31).fill(1), 3, 6);
    const capRemoval = (1 / 31) * (1 - 10 ** -0.6), need = 1 - 10 ** -0.3;
    expect(plan.cuts.length).toBe(Math.ceil(need / capRemoval)); // 21
    expect(plan.cuts.slice(0, 20).every((c) => c.cutDb === 6)).toBe(true);
    expect(plan.cuts[20].cutDb).toBeGreaterThan(0);
    expect(plan.cuts[20].cutDb).toBeLessThan(6);
    expect(plan.cuts.map((c) => c.band)).toEqual(Array.from({ length: 21 }, (_, i) => i)); // ties to the lower index
    expect(plan.dropDb).toBeCloseTo(3, 9);
  });
  it('flat spectrum with the cap at the target: cutting every band by g is the master fader (drop = g)', () => {
    const plan = planCuts([1, 1, 1, 1], 6, 6);
    expect(plan.cuts.length).toBe(4);
    expect(plan.dropDb).toBeCloseTo(6, 9);
    expect(plan.reached).toBe(true);
  });
  it('impossible target: cuts everything to the cap and reports the drop it could reach', () => {
    const plan = planCuts([0.6, 0.4], 10, 6);
    expect(plan.reached).toBe(false);
    expect(plan.cuts.map((c) => c.cutDb)).toEqual([6, 6]);
    expect(plan.dropDb).toBeCloseTo(6, 9);
    const limited = planCuts([0.5, 0.3, 0.2], 3, 6, 1);
    expect(limited.cuts.length).toBe(1);
    expect(limited.reached).toBe(false);
    expect(limited.dropDb).toBeCloseTo(-effectOfCut(0.5, 6), 9);
  });
  it('raw energies are normalised; zero bands are never cut; silence or a zero cap cannot reach a target', () => {
    expect(planCuts([2, 18], 1, 12).cuts[0].band).toBe(1);
    expect(planCuts([2, 18], 1, 12).dropDb).toBeCloseTo(planCuts([0.1, 0.9], 1, 12).dropDb, 12);
    const p = planCuts([1, 0, 0], 20, 6);
    expect(p.cuts.length).toBe(1);
    expect(planCuts([0, 0], 1, 6)).toEqual({ cuts: [], dropDb: 0, reached: false });
    expect(planCuts([1, 1], 1, 0)).toEqual({ cuts: [], dropDb: 0, reached: false });
    expect(() => planCuts([1, -1], 1, 6)).toThrow(RangeError);
    expect(() => planCuts([1, 1], NaN, 6)).toThrow(RangeError);
    expect(() => planCuts([1, 1], 1, -3)).toThrow(RangeError);
  });
  it('random spectra: every plan respects the cap, uses descending shares, and its drop matches effectOfCuts', () => {
    let s = 7; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let t = 0; t < 300; t++) {
      const e = Array.from({ length: 1 + Math.floor(r() * 31) }, () => r() ** 3);
      const target = r() * 8, cap = 1 + r() * 11;
      const plan = planCuts(e, target, cap);
      for (const c of plan.cuts) { expect(c.cutDb).toBeGreaterThan(0); expect(c.cutDb).toBeLessThanOrEqual(cap + 1e-12); }
      for (let i = 1; i < plan.cuts.length; i++) expect(e[plan.cuts[i - 1].band]).toBeGreaterThanOrEqual(e[plan.cuts[i].band]);
      expect(-effectOfCuts(e, plan.cuts)).toBeCloseTo(plan.dropDb, 9);
      if (plan.reached) expect(plan.dropDb).toBeCloseTo(target, 9);
      else expect(plan.cuts.every((c) => c.cutDb === cap) || e.every((v) => v === 0)).toBe(true);
      const full = planCuts(e, 100, cap); // the most the cap allows
      expect(plan.reached).toBe(target <= full.dropDb + 1e-9);
    }
  });
});
