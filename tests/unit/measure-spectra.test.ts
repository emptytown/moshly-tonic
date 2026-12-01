import { describe, expect, it } from 'vitest';
import { crossSpectra, transferFunction, h1, h2, coherence, unwrapPhase, wrapPhase } from '../../src/mcore/core/measure/spectra';
import { FFT } from '../../src/mcore/core/fft';
import { biquad, fir, gaussian, peaking, response } from './measure-signals';

const FS = 48000;
const deg = (r: number) => (r * 180) / Math.PI;

describe('FFT inverse', () => {
  it('inverse(transform(x)) = x', () => {
    const x = gaussian(1024, 1), re = Float64Array.from(x), im = new Float64Array(1024), f = new FFT(1024);
    f.transform(re, im); f.inverse(re, im);
    let err = 0; for (let i = 0; i < 1024; i++) err = Math.max(err, Math.abs(re[i] - x[i]), Math.abs(im[i]));
    expect(err).toBeLessThan(1e-12);
  });
});

describe('Welch cross-spectra: H1, H2, coherence', () => {
  it('recovers a known FIR filter magnitude and phase from white noise', () => {
    const h = [0.5, 0.3, -0.2, 0.1, 0.05, -0.02];
    const x = gaussian(FS * 4, 7), y = fir(x, h);
    const s = crossSpectra(x, y, FS, { size: 4096 });
    const tf = transferFunction(s);
    let magErr = 0, phErr = 0;
    for (let k = 1; k < 2048; k++) {
      const [r, i] = response(h, [1], k * s.binHz, FS);
      magErr = Math.max(magErr, Math.abs(tf.magnitudeDb[k] - 20 * Math.log10(Math.hypot(r, i))));
      phErr = Math.max(phErr, Math.abs(deg(wrapPhase(tf.phase[k] - Math.atan2(i, r)))));
    }
    console.log(`FIR: frames ${s.frames}, max |H1| error ${magErr.toFixed(4)} dB, max phase error ${phErr.toFixed(3)} deg`);
    expect(s.frames).toBeGreaterThan(80);
    expect(magErr).toBeLessThan(0.05);
    expect(phErr).toBeLessThan(0.5);
  });

  it('recovers a peaking biquad (+9 dB at 1 kHz, Q 2)', () => {
    const bq = peaking(1000, 9, 2, FS);
    const x = gaussian(FS * 4, 11), y = biquad(x, bq);
    const s = crossSpectra(x, y, FS, { size: 8192 });
    const tf = transferFunction(s);
    let magErr = 0, phErr = 0;
    for (let k = 1; k < 4096; k++) {
      const [r, i] = response(bq.b, bq.a, k * s.binHz, FS);
      magErr = Math.max(magErr, Math.abs(tf.magnitudeDb[k] - 20 * Math.log10(Math.hypot(r, i))));
      phErr = Math.max(phErr, Math.abs(deg(wrapPhase(tf.phase[k] - Math.atan2(i, r)))));
    }
    console.log(`biquad: max |H1| error ${magErr.toFixed(4)} dB, max phase error ${phErr.toFixed(3)} deg; peak ${tf.magnitudeDb[Math.round(1000 / s.binHz)].toFixed(3)} dB`);
    expect(magErr).toBeLessThan(0.05);
    expect(phErr).toBeLessThan(0.5);
  });

  it('output noise: coherence follows SNR/(1+SNR); H1 stays unbiased while H2 is biased by 1 + 1/SNR', () => {
    // y = g·x + n with uncorrelated white n: SNR is flat, so every bin estimates the same γ²
    for (const snrDb of [0, 6, 12]) {
      const snr = Math.pow(10, snrDb / 10);
      const N = FS * 8;
      const x = gaussian(N, 21), n = gaussian(N, 99, Math.sqrt(0.25 / snr));
      const y = new Float64Array(N); for (let i = 0; i < N; i++) y[i] = 0.5 * x[i] + n[i];
      const s = crossSpectra(x, y, FS, { size: 1024 });
      const g = coherence(s), H1 = h1(s), H2 = h2(s);
      let gm = 0, m1 = 0, m2 = 0, c = 0;
      for (let k = 10; k < 500; k++) { gm += g[k]; m1 += Math.hypot(H1.re[k], H1.im[k]); m2 += Math.hypot(H2.re[k], H2.im[k]); c++; }
      gm /= c; m1 /= c; m2 /= c;
      const theory = snr / (1 + snr);
      // the Welch estimate of γ² carries a small positive bias ≈ (1 − γ²)² / frames (and overlap makes frames count less)
      console.log(`SNR ${snrDb} dB, frames ${s.frames}: mean γ² ${gm.toFixed(4)} vs theory ${theory.toFixed(4)}; |H1| ${m1.toFixed(4)} (true 0.5), |H2| ${m2.toFixed(4)} (theory ${(0.5 * (1 + 1 / snr)).toFixed(4)})`);
      expect(Math.abs(gm - theory)).toBeLessThan(0.02);
      expect(Math.abs(m1 - 0.5) / 0.5).toBeLessThan(0.02);
      expect(Math.abs(m2 / (0.5 * (1 + 1 / snr)) - 1)).toBeLessThan(0.03);
      expect(Math.abs(m1 - 0.5)).toBeLessThan(Math.abs(m2 - 0.5));
    }
  });

  it('γ² = |H1| / |H2| bin by bin', () => {
    const x = gaussian(FS, 3), n = gaussian(FS, 4, 0.3), y = fir(x, [1, 0.5]); for (let i = 0; i < y.length; i++) y[i] += n[i];
    const s = crossSpectra(x, y, FS, { size: 1024 });
    const g = coherence(s), a = h1(s), b = h2(s);
    for (let k = 1; k < 512; k += 17) expect(g[k]).toBeCloseTo(Math.hypot(a.re[k], a.im[k]) / Math.hypot(b.re[k], b.im[k]), 9);
  });

  it('wraps and unwraps phase', () => {
    expect(wrapPhase(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapPhase(-0.5)).toBeCloseTo(-0.5, 12);
    const lin = Array.from({ length: 100 }, (_, k) => -0.4 * k);
    const u = unwrapPhase(lin.map(wrapPhase));
    for (let k = 0; k < 100; k++) expect(u[k]).toBeCloseTo(lin[k], 9);
  });
});

describe('public surface', () => {
  it('the engine index exports the measurement core', async () => {
    const e = await import('../../src/mcore');
    for (const name of ['crossSpectra', 'h1', 'h2', 'coherence', 'transferFunction', 'gccPhat', 'phaseSlopeDelay', 'logSweep', 'deconvolve', 'irFromTransfer', 'smoothPower', 'smoothComplex', 'minimumPhase', 'excessPhase', 'groupDelay', 'splitEqable'])
      expect(typeof (e as Record<string, unknown>)[name]).toBe('function');
  });
});
