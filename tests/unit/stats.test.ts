import { describe, expect, it } from 'vitest';
import { binomCdf, clopperPearson, songsNeeded } from '../../scripts/eval/stats';

describe('exact statistics for the evaluation', () => {
  it('binomial cdf', () => {
    expect(binomCdf(0, 1, 0.3)).toBeCloseTo(0.7, 10);
    expect(binomCdf(5, 10, 0.5)).toBeCloseTo(0.623046875, 9);
    expect(binomCdf(10, 10, 0.5)).toBe(1);
  });
  it('Clopper-Pearson: 13 of 13 means at least 75.3 % (95 %), the textbook value (a/2)^(1/n)', () => {
    const [lo, hi] = clopperPearson(13, 13);
    expect(lo).toBeCloseTo(0.025 ** (1 / 13), 4);
    expect(hi).toBe(1);
  });
  it('Clopper-Pearson for 12 of 13 and 0 of 10 match published tables', () => {
    const [lo, hi] = clopperPearson(12, 13);
    expect(lo).toBeCloseTo(0.6397, 3); expect(hi).toBeCloseTo(0.9981, 3);
    expect(clopperPearson(0, 10)[1]).toBeCloseTo(0.3085, 3);
  });
  it('about 139 songs to pin a 90 % coverage to +-5 points', () => { expect(songsNeeded(0.9, 0.05)).toBe(139); });
});
