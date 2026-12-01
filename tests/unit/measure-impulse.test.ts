import { describe, expect, it } from 'vitest';
import { logSweep, deconvolve, convolve, harmonicLeadSeconds, irFromTransfer } from '../../src/mcore/core/measure/impulse';
import { crossSpectra, h1, coherence } from '../../src/mcore/core/measure/spectra';
import { FFT } from '../../src/mcore/core/fft';
import { fir, gaussian } from './measure-signals';

const FS = 48000;

/** A smooth low-pass FIR (Hann-windowed sinc, cut-off 8 kHz), 31 taps, preceded by `lead` zeros: a delay plus a filter. */
function system(lead: number): Float64Array {
  const taps = 31, fc = 8000 / FS, h = new Float64Array(lead + taps);
  for (let i = 0; i < taps; i++) {
    const t = i - (taps - 1) / 2, sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
    h[lead + i] = sinc * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (taps + 1)));
  }
  return h;
}
const argmaxAbs = (v: ArrayLike<number>, from = 0, to = v.length) => { let b = from; for (let i = from; i < to; i++) if (Math.abs(v[i]) > Math.abs(v[b])) b = i; return b; };

describe('exponential sine sweep (Farina 2000)', () => {
  const sweep = logSweep(20, 20000, 2, FS);

  it('sweep ⊛ inverse is a unit impulse at zeroIndex', () => {
    const { ir, zeroIndex } = deconvolve(sweep.signal, sweep);
    const peak = argmaxAbs(ir);
    let side = 0; for (let i = 0; i < ir.length; i++) if (Math.abs(i - zeroIndex) > 50) side = Math.max(side, Math.abs(ir[i]));
    console.log(`sweep self-deconvolution: peak ${ir[peak].toFixed(4)} at ${peak - zeroIndex} samples from zeroIndex, largest value >50 samples away ${(20 * Math.log10(side / ir[peak])).toFixed(1)} dB`);
    expect(peak).toBe(zeroIndex);
    // the impulse is band-limited to f1..f2, so its peak is the fraction of the spectrum covered: (f2 − f1) / (fs / 2)
    expect(Math.abs(ir[peak] - (20000 - 20) / (FS / 2))).toBeLessThan(0.01);
    expect(side / ir[peak]).toBeLessThan(0.01);
  });

  it('recovers a known FIR system, and its peak gives the delay', () => {
    const lead = 480; // 10 ms
    const h = system(lead);
    const rec = convolve(sweep.signal, h);
    const { ir, zeroIndex } = deconvolve(rec, sweep);
    let err = 0, ref = 0;
    for (let i = 0; i < h.length; i++) { err = Math.max(err, Math.abs(ir[zeroIndex + i] - h[i])); ref = Math.max(ref, Math.abs(h[i])); }
    const peak = argmaxAbs(ir, zeroIndex - 1000, zeroIndex + 5000) - zeroIndex;
    const truePeak = argmaxAbs(h);
    // frequency response of the recovered IR (from −4096 to +12288 samples around t = 0: the 20 Hz band edge rings for
    // tens of milliseconds, so a short window would cost low-frequency accuracy) against the true one, 100 Hz – 10 kHz
    const n = 16384, fft = new FFT(n), a = new Float64Array(n), ai = new Float64Array(n), b = new Float64Array(n), bi = new Float64Array(n);
    for (let i = -4096; i < n - 4096; i++) a[(i + n) % n] = ir[zeroIndex + i];
    b.set(h); fft.transform(a, ai); fft.transform(b, bi);
    let dbErr = 0, worstHz = 0, worstGain = 0;
    for (let k = Math.ceil((100 * n) / FS); k <= (10000 * n) / FS; k++) {
      const hb = Math.hypot(b[k], bi[k]); if (hb < 0.1) continue; // skip the stop band
      const e = Math.abs(20 * Math.log10(Math.hypot(a[k], ai[k]) / hb)); if (e > dbErr) { dbErr = e; worstHz = (k * FS) / n; worstGain = hb; }
    }
    console.log(`sweep FIR: max tap error ${(err / ref * 100).toFixed(2)} % of peak tap, IR peak at ${peak} samples (true ${truePeak}), max response error 100 Hz–10 kHz ${dbErr.toFixed(3)} dB at ${worstHz.toFixed(0)} Hz (|H| ${worstGain.toFixed(3)})`);
    expect(peak).toBe(truePeak);
    expect(err / ref).toBeLessThan(0.02);
    expect(dbErr).toBeLessThan(0.1);
  });

  it('harmonic distortion lands before t = 0, at −L·ln k', () => {
    const rec = sweep.signal.map((v) => v + 0.1 * v * v * v); // cubic: 3rd harmonic (and some 1st)
    const { ir, zeroIndex } = deconvolve(rec, sweep);
    const lead3 = Math.round(harmonicLeadSeconds(sweep, 3) * FS);
    const found = argmaxAbs(ir, 0, zeroIndex - 200);
    console.log(`3rd harmonic expected ${lead3} samples (${(lead3 / FS * 1000).toFixed(1)} ms) before t = 0, found ${zeroIndex - found}; level ${(20 * Math.log10(Math.abs(ir[found]) / Math.abs(ir[zeroIndex]))).toFixed(1)} dB re linear`);
    expect(Math.abs(zeroIndex - found - lead3)).toBeLessThanOrEqual(2);
  });
});

describe('impulse response from H1', () => {
  // the 2.5 % tap error is mostly window decorrelation: a 255-sample delay in a 4096 Hann frame lowers |H1| by ≈ 2.5 %
  // (delay-compensate before estimating H in the app)
  it('recovers the FIR taps and the delay from noise-driven H1', () => {
    const h = system(240); // 5 ms + filter
    const x = gaussian(FS * 6, 3), y = fir(x, h);
    const s = crossSpectra(x, y, FS, { size: 4096 });
    const H = h1(s);
    const ir = irFromTransfer(H.re, H.im, { coherence: coherence(s), minCoherence: 0.5 });
    let err = 0, ref = 0;
    for (let i = 0; i < h.length; i++) { err = Math.max(err, Math.abs(ir[i] - h[i])); ref = Math.max(ref, Math.abs(h[i])); }
    const peak = argmaxAbs(ir), truePeak = argmaxAbs(h);
    console.log(`IR from H1: max tap error ${(err / ref * 100).toFixed(2)} % of peak, peak at ${peak} (true ${truePeak})`);
    expect(peak).toBe(truePeak);
    expect(err / ref).toBeLessThan(0.05);
  });
});
