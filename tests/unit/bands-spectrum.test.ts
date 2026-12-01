import { describe, expect, it } from 'vitest';
import { bandsFromSpectrum } from '../../src/mcore/core/spl/bands';

describe('third-octave bands from a live FFT spectrum (RTA)', () => {
  it('puts a 1 kHz tone in the 1 kHz band, about 40 dB above the rest', () => {
    const sr = 48000, n = 8192, bins = new Float32Array(n / 2).fill(-120);
    const k = Math.round(1000 / (sr / n)); bins[k] = -20;
    const bands = bandsFromSpectrum(bins, sr, n);
    const top = bands.reduce((a, b) => (b.db > a.db ? b : a));
    expect(top.nominal).toBe(1000);
    expect(top.db).toBeGreaterThan(-21);
    const others = bands.filter((b) => b.nominal !== 1000 && b.bins > 0);
    expect(Math.max(...others.map((b) => b.db))).toBeLessThan(top.db - 40);
  });
});
