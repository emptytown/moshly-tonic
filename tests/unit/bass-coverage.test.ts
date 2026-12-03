import { describe, expect, it } from 'vitest';
import { bassCoverage, MIN_BASS_COVERAGE } from '../../src/mcore/core/pitch';

const frame = (pc: number | null) => Array.from({ length: 12 }, (_, i) => (i === pc ? 1 : 0));

describe('bass coverage (is there a bass line to use as key evidence?)', () => {
  it('a bass under most frames counts', () => {
    const bass = [0, 0, 7, 7, 5, 5, 0, null].map(frame), w = new Array(8).fill(1);
    expect(bassCoverage(bass, w)).toBeCloseTo(7 / 8);
    expect(bassCoverage(bass, w)).toBeGreaterThanOrEqual(MIN_BASS_COVERAGE);
  });
  it('a melody that dips below the bass limit only at a phrase end does not', () => {
    const bass = [null, null, null, null, null, null, 10, 10].map(frame), w = new Array(8).fill(1);
    expect(bassCoverage(bass, w)).toBeLessThan(MIN_BASS_COVERAGE);
  });
  it('is energy-weighted and empty-safe', () => {
    expect(bassCoverage([frame(0), frame(null)], [3, 1])).toBeCloseTo(0.75);
    expect(bassCoverage([], [])).toBe(0);
  });
});
