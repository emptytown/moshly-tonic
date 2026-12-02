import { describe, expect, it } from 'vitest';
import { integratedLoudness, loudnessProfile, truePeakDb } from '../../src/mcore/core/loudness';
import { checkOctave } from '../../src/mcore/core/octave';
import { HzMeter } from '../../src/mcore/bridges/hz';
import { rtaBands } from '../../src/mcore/core/spl/bands';

const sr = 48000;
const sine = (hz: number, amp: number, s: number, phase = 0) => Float32Array.from({ length: Math.round(s * sr) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / sr + phase));

describe('EBU R128 profile', () => {
  it('a steady 1 kHz sine at -23 dBFS in both channels reads -23 LUFS and has no range', () => {
    // EBU Tech 3341: 1 kHz stereo sine at -23 dBFS reads -23 LUFS (K-weighting ~ +0.7 dB at 1 kHz, offset -0.691 cancels it)
    const x = sine(1000, 10 ** (-23 / 20), 10);
    const p = loudnessProfile(x, x, sr);
    expect(p.integrated!).toBeCloseTo(-23, 0);
    expect(p.momentaryMax!).toBeCloseTo(-23, 0);
    expect(p.shortTermMax!).toBeCloseTo(-23, 0);
    expect(p.range!).toBeLessThan(0.5);
    expect(p.integrated).toBe(integratedLoudness(x, x, sr));
  });
  it('two levels 10 dB apart give an LRA near 10 LU (Tech 3342 case)', () => {
    const a = sine(1000, 10 ** (-30 / 20), 20), b = sine(1000, 10 ** (-20 / 20), 20), x = new Float32Array(a.length + b.length);
    x.set(a); x.set(b, a.length);
    const p = loudnessProfile(x, x, sr);
    expect(p.range!).toBeGreaterThan(9);
    expect(p.range!).toBeLessThan(11);
  });
});

describe('true peak', () => {
  it('finds the inter-sample peak of a sine at fs/4 sampled at 45°', () => {
    // samples land at ±0.707 of the true amplitude: sample peak -3 dB, true peak 0 dB
    const x = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((Math.PI / 2) * i + Math.PI / 4));
    let sp = 0; for (const v of x) sp = Math.max(sp, Math.abs(v));
    expect(20 * Math.log10(sp)).toBeCloseTo(-3.01, 1);
    expect(truePeakDb(x)).toBeGreaterThan(-0.6);
    expect(truePeakDb(x)).toBeLessThan(0.3);
  });
});

describe('octave check', () => {
  it('keeps a note whose partials are all multiples of f', () => {
    const x = new Float32Array(8192); for (let k = 1; k <= 6; k++) { const s = sine(110 * k, 1 / k, 8192 / sr); for (let i = 0; i < x.length; i++) x[i] += s[i]; }
    expect(checkOctave(x, sr, 110)).toBe(110);
  });
  it('drops an octave when the odd partials of f/2 are there (weak fundamental)', () => {
    const x = new Float32Array(8192); for (let k = 1; k <= 8; k++) { const s = sine(41.2 * k, k === 1 ? 0.05 : 1 / k, 8192 / sr); for (let i = 0; i < x.length; i++) x[i] += s[i]; }
    expect(checkOctave(x, sr, 82.4)).toBeCloseTo(41.2, 5);
  });
});

describe('HzMeter', () => {
  it('reads a steady 1 kHz sine: LAeq and LAF at its RMS (A = 0 dB at 1 kHz), LCpeak at its peak', () => {
    const m = new HzMeter(sr), x = sine(1000, 0.5, 3);
    for (let i = 0; i < x.length; i += 800) m.push(x.subarray(i, i + 800));
    const l = m.read();
    const rms = 20 * Math.log10(0.5 / Math.SQRT2);
    expect(l.laeq).toBeCloseTo(rms, 0);
    expect(l.laf).toBeCloseTo(rms, 0);
    expect(l.las).toBeCloseTo(rms, 0);
    expect(l.lcpeak).toBeCloseTo(20 * Math.log10(0.5), 0);
    expect(l.seconds).toBeCloseTo(3, 3);
    expect(l.calibrated).toBe(false);
  });
  it('A-weighting pulls a 50 Hz tone down by about 30 dB', () => {
    const m = new HzMeter(sr); m.push(sine(50, 0.5, 2));
    expect(m.read().laeq).toBeLessThan(20 * Math.log10(0.5 / Math.SQRT2) - 28);
  });
});

describe('two-resolution RTA', () => {
  it('takes the low bands from the long FFT and marks bands with too few bins', () => {
    const flat = (n: number) => new Float32Array(n / 2).fill(-60);
    const r = rtaBands({ db: flat(8192), fftSize: 8192 }, { db: flat(32768), fftSize: 32768 }, sr);
    const b25 = r.find((b) => b.nominal === 25)!, b1k = r.find((b) => b.nominal === 1000)!;
    expect(b25.bins).toBeGreaterThanOrEqual(3);
    expect(b25.reliable).toBe(true);
    const short = rtaBands({ db: flat(8192), fftSize: 8192 }, null, sr).find((b) => b.nominal === 25)!;
    expect(short.reliable).toBe(false);
    expect(b1k.bins).toBeGreaterThan(30);
  });
});
