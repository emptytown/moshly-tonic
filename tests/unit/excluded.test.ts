import { describe, expect, it } from 'vitest';
import { excludedRegions, totalSeconds } from '../../src/state/slots';
import { extractParts } from '../../src/audio/decode';

describe('excludedRegions', () => {
  it('is the gaps before, between and after the slots', () => {
    expect(excludedRegions([{ start: 10, end: 20 }, { start: 30, end: 40 }], 50)).toEqual([{ start: 0, end: 10 }, { start: 20, end: 30 }, { start: 40, end: 50 }]);
  });
  it('counts overlapping and unordered slots once', () => {
    expect(excludedRegions([{ start: 15, end: 30 }, { start: 5, end: 20 }], 40)).toEqual([{ start: 0, end: 5 }, { start: 30, end: 40 }]);
  });
  it('is the whole file without slots, and nothing when the slots cover it', () => {
    expect(excludedRegions([], 30)).toEqual([{ start: 0, end: 30 }]);
    expect(excludedRegions([{ start: 0, end: 30 }], 30)).toEqual([]);
  });
  it('drops gaps under 0.25 s and stops at 60 s in total', () => {
    expect(excludedRegions([{ start: 0.1, end: 10 }], 10)).toEqual([]);
    const r = excludedRegions([{ start: 40, end: 50 }], 120);
    expect(r).toEqual([{ start: 0, end: 40 }, { start: 50, end: 70 }]);
    expect(totalSeconds(r)).toBe(60);
  });
});

describe('extractParts', () => {
  const sr = 1000;
  const buf = (data: Float32Array) => ({ sampleRate: sr, length: data.length, numberOfChannels: 1, getChannelData: () => data }) as unknown as AudioBuffer;
  it('joins the parts in order with short fades at the joins only', () => {
    const data = new Float32Array(3000).fill(1);
    const { left, right } = extractParts(buf(data), [{ start: 0, end: 1 }, { start: 2, end: 3 }]);
    expect(left.length).toBe(2000);
    expect(right).toBe(left);
    expect(left[0]).toBe(1); // the file's own start is not faded
    expect(left[999]).toBeLessThan(0.01); // fade out before the join
    expect(left[1000]).toBe(0); // fade in after it
    expect(left[1500]).toBe(1);
    expect(left[1999]).toBe(1); // the file's own end is not faded
  });
});
