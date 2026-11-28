import { describe, expect, it } from 'vitest';
import { conformalQuantile, predictionSet } from '../../src/analysis/conformal';
import { estimateKey } from '../../src/analysis/key';

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

describe('conformal quantile', () => {
  it('uses the finite-sample rank ceil((n + 1)(1 - alpha))', () => {
    expect(conformalQuantile([0, 1, 2, 3, 4, 5, 6, 7, 8], 0.1)).toBe(8); // n = 9 -> k = 9 -> the 9th smallest
    expect(conformalQuantile([5, 1, 3, 2, 4, 0, 9, 8, 7, 6, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], 0.1)).toBe(18); // n = 20 -> k = 19
  });
  it('says "every key" when there is too little calibration data for the level', () => {
    expect(conformalQuantile([0, 0.1, 0.2, 0.3, 0.4], 0.1)).toBe(Infinity); // n = 5 -> k = 6 > n
    expect(conformalQuantile([], 0.1)).toBe(Infinity);
  });
});

describe('prediction set', () => {
  const ranked = [{ r: 0.9 }, { r: 0.85 }, { r: 0.6 }, { r: 0.2 }];
  it('keeps every key within q of the best and always the best', () => {
    expect(predictionSet(ranked, 0.1).length).toBe(2);
    expect(predictionSet(ranked, 0.4).length).toBe(3);
    expect(predictionSet(ranked, 0).length).toBe(1);
    expect(predictionSet([], 0.1)).toEqual([]);
  });
  it('has the promised coverage on exchangeable data (simulation: 500 calibration, 20 000 test, alpha 0.1)', () => {
    const rand = rng(42);
    // true-key gap: 0 in 70 % of clips, otherwise a positive gap with a heavy-ish tail
    const draw = () => (rand() < 0.7 ? 0 : -Math.log(1 - rand()) * 0.15);
    const cal = Array.from({ length: 500 }, draw), q = conformalQuantile(cal, 0.1);
    const covered = Array.from({ length: 20000 }, draw).filter((g) => g <= q).length / 20000;
    expect(covered).toBeGreaterThanOrEqual(0.9 - 0.01);
    expect(covered).toBeLessThanOrEqual(0.9 + 0.03);
  });
});

describe('key result carries the conformal set', () => {
  const chroma = (pcs: number[]) => { const c = new Array(12).fill(0.02); pcs.forEach((p) => (c[p] = 1)); return c; };
  it('a clear profile gives a small set that contains the best key', () => {
    const r = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11]));
    expect(r.set.level).toBe(0.9);
    expect(r.set.keys).toContain(r.candidates[0].key);
    expect(r.set.keys.length).toBeLessThanOrEqual(4);
  });
  it('no information gives every key', () => {
    expect(estimateKey(new Array(12).fill(1)).set.keys.length).toBe(24);
  });
});
