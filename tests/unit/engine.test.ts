import { describe, expect, it } from 'vitest';
import { FFT } from '../../src/mcore/core/fft';
import { blackmanHarris62, hann } from '../../src/mcore/core/window';
import { integratedLoudness, kWeighting } from '../../src/mcore/core/loudness';
import { spectralCentroid, spectralPeaks } from '../../src/mcore/core/spectral';

const SR = 44100;
const tone = (f: number, secs: number, amp = 1) => Float32Array.from({ length: Math.round(secs * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));
const db = (x: number) => 10 ** (x / 20);

describe('FFT', () => {
  it('matches a naive DFT', () => {
    const n = 64, x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1) + (i % 5) * 0.1);
    const re = Float64Array.from(x), im = new Float64Array(n);
    new FFT(n).transform(re, im);
    for (let k = 0; k < n; k++) {
      let sr = 0, si = 0;
      for (let t = 0; t < n; t++) { sr += x[t] * Math.cos((2 * Math.PI * k * t) / n); si -= x[t] * Math.sin((2 * Math.PI * k * t) / n); }
      expect(re[k]).toBeCloseTo(sr, 8); expect(im[k]).toBeCloseTo(si, 8);
    }
  });
  it('satisfies Parseval and rejects non powers of two', () => {
    const n = 1024, re = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 0.31) * Math.exp(-i / 700)), im = new Float64Array(n);
    const e = re.reduce((a, v) => a + v * v, 0);
    new FFT(n).transform(re, im);
    expect(re.reduce((a, v, i) => a + v * v + im[i] * im[i], 0) / n).toBeCloseTo(e, 8);
    expect(() => new FFT(1000)).toThrow(/power of two/);
  });
  it('puts a bin-centred tone in the right bin', () => {
    const n = 4096, k0 = 100, f = (k0 * SR) / n, out = new Float32Array(n / 2 + 1);
    new FFT(n).magnitude(tone(f, n / SR).subarray(0, n), hann(n), out);
    expect(out.indexOf(Math.max(...out))).toBe(k0);
  });
});

describe('windows', () => {
  it('have the expected shape', () => {
    const h = hann(8); expect(h[0]).toBe(0); expect(h[4]).toBeCloseTo(1, 12);
    const b = blackmanHarris62(8); expect(b[0]).toBeCloseTo(0.44959 - 0.49364 + 0.05677, 10); expect(b[4]).toBeCloseTo(0.44959 + 0.49364 + 0.05677, 10);
  });
});

describe('spectral descriptors', () => {
  const n = 4096;
  const mag = (x: Float32Array) => { const o = new Float32Array(n / 2 + 1); new FFT(n).magnitude(x.subarray(0, n), blackmanHarris62(n), o); return o; };
  it('centroid of a pure tone is near its frequency (window leakage biases it slightly upward) and orders tones correctly', () => {
    const c = (f: number) => spectralCentroid(mag(tone(f, 0.2)), SR, n);
    expect(Math.abs(c(1000) - 1000)).toBeLessThan(100);
    expect(Math.abs(c(3000) - 3000)).toBeLessThan(100);
    expect(c(3000)).toBeGreaterThan(c(1000)); expect(c(1000)).toBeGreaterThan(c(440));
  });
  it('centroid of silence is 0', () => expect(spectralCentroid(new Float32Array(n / 2 + 1), SR, n)).toBe(0));
  it('finds the frequency of a detuned tone to within 1 Hz by interpolation', () => {
    const p = spectralPeaks(mag(tone(440.7, 0.2)), SR, n);
    expect(Math.abs(p[0].freq - 440.7)).toBeLessThan(1);
  });
  it('finds several partials, strongest first', () => {
    const x = tone(220, 0.2, 0.5).map((v, i) => v + 0.25 * Math.sin((2 * Math.PI * 660 * i) / SR));
    const p = spectralPeaks(mag(x), SR, n, { relThreshold: 0.05 });
    expect(p.length).toBe(2);
    expect(Math.abs(p[0].freq - 220)).toBeLessThan(1); expect(Math.abs(p[1].freq - 660)).toBeLessThan(1);
  });
});

describe('integrated loudness (BS.1770-4 / EBU R128)', () => {
  it('a 997 Hz stereo sine at -23 dBFS reads -23 LUFS (EBU reference)', () => {
    const x = tone(997, 12, db(-23));
    expect(integratedLoudness(x, x, SR)!).toBeCloseTo(-23, 1);
  });
  it('a full-scale 997 Hz sine in one channel only reads -3.01 LUFS', () => {
    const x = tone(997, 12, 1);
    expect(integratedLoudness(x, new Float32Array(x.length), SR)!).toBeCloseTo(-3.01, 1);
  });
  it('is 6 dB louder for double the amplitude', () => {
    const a = tone(997, 8, 0.1), b = tone(997, 8, 0.2);
    expect(integratedLoudness(b, b, SR)! - integratedLoudness(a, a, SR)!).toBeCloseTo(6.02, 2);
  });
  it('the gate ignores silence between loud passages', () => {
    const loud = tone(997, 6, db(-20)), x = new Float32Array(loud.length * 3);
    x.set(loud, 0); x.set(loud, loud.length * 2);
    // Blocks straddling a loud/silent boundary are above the relative gate, so they pull the mean down a little, as the standard says.
    expect(Math.abs(integratedLoudness(x, x, SR)! + 20)).toBeLessThan(0.2);
  });
  it('returns null for silence or under 400 ms', () => {
    expect(integratedLoudness(new Float32Array(SR * 3), new Float32Array(SR * 3), SR)).toBeNull();
    expect(integratedLoudness(tone(997, 0.3), tone(997, 0.3), SR)).toBeNull();
  });
  it('K-weighting has ~0 dB gain at 997 Hz, boosts highs ~4 dB and cuts lows', () => {
    const gain = (f: number) => {
      const [s, h] = kWeighting(SR); const w = (2 * Math.PI * f) / SR;
      const H = (q: { b0: number; b1: number; b2: number; a1: number; a2: number }) => {
        const nr = q.b0 + q.b1 * Math.cos(w) + q.b2 * Math.cos(2 * w), ni = -(q.b1 * Math.sin(w) + q.b2 * Math.sin(2 * w));
        const dr = 1 + q.a1 * Math.cos(w) + q.a2 * Math.cos(2 * w), di = -(q.a1 * Math.sin(w) + q.a2 * Math.sin(2 * w));
        return Math.hypot(nr, ni) / Math.hypot(dr, di);
      };
      return 20 * Math.log10(H(s) * H(h));
    };
    expect(Math.abs(gain(997) - 0.691)).toBeLessThan(0.05);
    expect(gain(10000)).toBeGreaterThan(3.5);
    expect(gain(20)).toBeLessThan(-3);
  });
});
