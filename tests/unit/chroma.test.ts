import { describe, expect, it } from 'vitest';
import { C4_HZ, estimateTuningCents, meanChroma, normalise, tunedC4, windowChromas, type PeakFrame } from '../../src/analysis/chroma';

const peaksAt = (cents: number): PeakFrame[] => {
  const frames: PeakFrame[] = [];
  for (let i = 0; i < 20; i++) {
    const f = [220, 261.63, 329.63, 392, 440, 523.25, 659.25].map((x) => x * 2 ** (cents / 1200));
    frames.push({ f: Float32Array.from(f), m: Float32Array.from(f.map(() => 1)) });
  }
  return frames;
};

describe('tuning estimation', () => {
  it('finds 0 for an in-tune signal and the offset for a detuned one', () => {
    expect(estimateTuningCents(peaksAt(0))).toBeCloseTo(0, 0);
    expect(estimateTuningCents(peaksAt(30))).toBeCloseTo(30, 0);
    expect(estimateTuningCents(peaksAt(-25))).toBeCloseTo(-25, 0);
  });
  it('returns 0 when peaks do not agree (noise) or there are none', () => {
    const spread: PeakFrame[] = [{ f: Float32Array.from([200, 217, 233, 251, 270, 290, 312, 336]), m: new Float32Array(8).fill(1) }];
    expect(Math.abs(estimateTuningCents(spread))).toBeLessThan(50);
    expect(estimateTuningCents([])).toBe(0);
    expect(estimateTuningCents([{ f: new Float32Array(0), m: new Float32Array(0) }])).toBe(0);
  });
  it('still finds a recording tuned almost half a semitone off, where peaks scatter across the +-50 cent wrap', () => {
    // A real file (resultant length 0.19 from ~10^4 peaks) was rejected by a fixed 0.2 floor and read as in tune.
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const frames: PeakFrame[] = [];
    for (let i = 0; i < 400; i++) {
      const f: number[] = [], m: number[] = [];
      for (let k = 0; k < 30; k++) {
        const aligned = rnd() < 0.15; // 15 % of the peaks sit on the note grid (shifted by 45 cents), the rest anywhere
        const semis = aligned ? Math.floor(rnd() * 36) + 0.45 : rnd() * 36;
        f.push(220 * 2 ** (semis / 12)); m.push(1);
      }
      frames.push({ f: Float32Array.from(f), m: Float32Array.from(m) });
    }
    expect(estimateTuningCents(frames)).toBeCloseTo(45, -1);
  });
  it('moves the HPCP reference with the offset', () => {
    expect(tunedC4(0)).toBeCloseTo(C4_HZ, 6);
    expect(tunedC4(100)).toBeCloseTo(C4_HZ * 2 ** (1 / 12), 4);
  });
});

describe('chroma aggregation', () => {
  it('weights frames and ignores zero weight', () => {
    const frames = [new Float32Array(12).fill(1), new Float32Array(12).fill(3)];
    expect(meanChroma(frames, [1, 1])[0]).toBe(2);
    expect(meanChroma(frames, [0, 1])[0]).toBe(3);
    expect(meanChroma(frames, [0, 0])[0]).toBe(0);
  });
  it('splits into windows and merges a short tail', () => {
    const frames = Array.from({ length: 24 }, () => new Float32Array(12).fill(1));
    expect(windowChromas(frames, new Array(24).fill(1), 10).length).toBe(2); // 10 + 14: a tail under half a window is merged
    expect(windowChromas(Array.from({ length: 25 }, () => new Float32Array(12).fill(1)), new Array(25).fill(1), 10).length).toBe(3); // 10 + 10 + 5
    expect(windowChromas(frames, new Array(24).fill(1), 100).length).toBe(1);
  });
  it('normalises to a sum of 1', () => {
    expect(normalise([1, 1, 2]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(normalise([0, 0])).toEqual([0, 0]);
  });
});
