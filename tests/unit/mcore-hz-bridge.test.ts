import { describe, expect, it } from 'vitest';
import { hzFrame } from '../../src/mcore/bridges/hz';

describe('MCore Hz bridge (real time)', () => {
  it('reads a low E from a block with its fundamental removed (phone microphone), with level and RTA', () => {
    const sr = 48000, n = 8192, f0 = 82.41, time = new Float32Array(n);
    for (let i = 0; i < n; i++) for (let h = 2; h <= 6; h++) time[i] += (0.3 / h) * Math.sin((2 * Math.PI * f0 * h * i) / sr);
    const spectrum = new Float32Array(n / 2).fill(-120); spectrum[Math.round((2 * f0) / (sr / n))] = -12;
    const fr = hzFrame(time, spectrum, sr, n);
    expect(fr.pitch?.note).toBe('E2');
    expect(Math.abs(fr.pitch!.cents)).toBeLessThanOrEqual(3);
    expect(fr.peakDb).toBeLessThan(0); expect(fr.peakDb).toBeGreaterThan(-20);
    expect(fr.bands.find((b) => b.nominal === 160)!.db).toBeGreaterThan(-15);
  });
  it('a silent block has no note and reads -Infinity', () => {
    const fr = hzFrame(new Float32Array(8192), new Float32Array(4096).fill(-Infinity), 48000, 8192);
    expect(fr.pitch).toBeNull(); expect(fr.peakDb).toBe(-Infinity);
  });
});
