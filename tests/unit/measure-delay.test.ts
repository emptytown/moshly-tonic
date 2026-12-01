import { describe, expect, it } from 'vitest';
import { crossSpectra } from '../../src/mcore/core/measure/spectra';
import { gccPhat, phaseSlopeDelay } from '../../src/mcore/core/measure/delay';
import { gaussian, shapeCircular } from './measure-signals';

const FS = 48000;
const N = 1 << 18; // 5.46 s, a power of two so the circular delay is exact

/** Reference x, measurement y = x delayed by `samples` (fractional), shaped by `gain`, plus white noise at `noiseRms`. */
function pair(samples: number, seed: number, noiseRms: number, gain?: (f: number) => number, polarity = 1) {
  const x = gaussian(N, seed);
  const y = shapeCircular(x, samples, gain, FS), n = gaussian(N, seed + 1000, noiseRms);
  for (let i = 0; i < N; i++) y[i] = polarity * y[i] + n[i];
  return { x, y };
}

describe('delay finding', () => {
  it('GCC-PHAT finds integer and fractional delays broadband, with noise (SNR 0 dB)', () => {
    for (const ms of [5, 12.37, -3.21]) {
      const d = (ms / 1000) * FS;
      const { x, y } = pair(d, 5, 1);
      const s = crossSpectra(x, y, FS, { size: 8192 });
      const g = gccPhat(s);
      const p = phaseSlopeDelay(s, { band: [100, 20000], coarseSeconds: g.seconds });
      const eg = (g.seconds - ms / 1000) * 1e6, ep = (p.seconds - ms / 1000) * 1e6;
      console.log(`broadband ${ms} ms (${d.toFixed(2)} samples): GCC-PHAT error ${eg.toFixed(2)} µs, confidence ${g.confidence.toFixed(3)}; phase slope error ${ep.toFixed(3)} µs (±${(p.stdErrorSeconds * 1e6).toFixed(3)}), φ0 ${p.phase0.toFixed(3)} rad`);
      expect(Math.abs(eg)).toBeLessThan(2); // 0.1 sample at 48 kHz is 2.08 µs
      expect(Math.abs(ep)).toBeLessThan(1);
      expect(g.polarity).toBe(1);
      expect(Math.abs(p.phase0)).toBeLessThan(0.05);
    }
  });

  it('flags polarity inversion: GCC-PHAT polarity -1, phase slope φ0 ≈ π', () => {
    const { x, y } = pair(100.5, 9, 0.5, undefined, -1);
    const s = crossSpectra(x, y, FS, { size: 8192 });
    const g = gccPhat(s);
    const p = phaseSlopeDelay(s, { band: [100, 20000], coarseSeconds: g.seconds });
    expect(g.polarity).toBe(-1);
    expect(Math.abs(g.samples - 100.5)).toBeLessThan(0.1);
    expect(Math.abs(Math.abs(p.phase0) - Math.PI)).toBeLessThan(0.05);
  });

  // the measured signal only carries 30–120 Hz (zero-phase band-pass), plus broadband microphone noise
  const sub = (f: number) => (f >= 30 && f <= 120 ? 1 : 0.001);
  const rms = (v: number[]) => Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length) * 1e6;
  const truth = 0.01237;

  function subTrials(phase: number) {
    const eg: number[] = [], egw: number[] = [], ep: number[] = [], ep0: number[] = [], phi: number[] = [];
    for (let t = 0; t < 8; t++) {
      const x = gaussian(N, 100 + t);
      const y = shapeCircular(x, truth * FS, sub, FS, phase), n = gaussian(N, 200 + t, 0.05);
      for (let i = 0; i < N; i++) y[i] += n[i];
      const s = crossSpectra(x, y, FS, { size: 16384 });
      const g = gccPhat(s, { band: [30, 120] });
      const gw = gccPhat(s, { band: [30, 120], coherenceWeight: true });
      const p = phaseSlopeDelay(s, { band: [30, 120], coarseSeconds: g.seconds });
      const p0 = phaseSlopeDelay(s, { band: [30, 120], coarseSeconds: g.seconds, phase0: 0 });
      eg.push(g.seconds - truth); egw.push(gw.seconds - truth); ep.push(p.seconds - truth); ep0.push(p0.seconds - truth); phi.push(p.phase0);
    }
    return { eg: rms(eg), egw: rms(egw), ep: rms(ep), ep0: rms(ep0), phi: phi.reduce((a, b) => a + b, 0) / phi.length };
  }

  it('subwoofer band 30–120 Hz, pure delay: GCC-PHAT beats a free phase-slope fit; phase slope with the intercept fixed at 0 is best', () => {
    const r = subTrials(0);
    console.log(`sub band pure delay 12.37 ms, 8 trials, RMS error: GCC-PHAT ${r.eg.toFixed(1)} µs, GCC-PHAT+coherence ${r.egw.toFixed(1)} µs, phase slope (free φ0) ${r.ep.toFixed(1)} µs, phase slope (φ0 = 0) ${r.ep0.toFixed(1)} µs`);
    // a narrow band makes slope and intercept nearly collinear: the free fit pays ≈ sqrt(Σf² / Σ(f − f̄)²) ≈ 3× in precision
    expect(r.ep).toBeGreaterThan(r.eg);
    expect(r.ep0).toBeLessThan(r.eg);
    expect(r.ep).toBeLessThan(50);
  });

  it('subwoofer band 30–120 Hz with a 90° phase offset (crossover-like): GCC-PHAT is pulled off by milliseconds, phase slope is not', () => {
    const r = subTrials(-Math.PI / 2);
    console.log(`sub band 12.37 ms + (−90°), 8 trials, RMS error: GCC-PHAT ${r.eg.toFixed(1)} µs, GCC-PHAT+coherence ${r.egw.toFixed(1)} µs, phase slope (free φ0) ${r.ep.toFixed(1)} µs, mean φ0 ${(r.phi * 180 / Math.PI).toFixed(2)}°`);
    expect(r.ep).toBeLessThan(50);
    expect(r.eg).toBeGreaterThan(20 * r.ep);
    expect(Math.abs(r.phi + Math.PI / 2)).toBeLessThan(0.05);
  });

  it('phase slope separates a delay from a constant phase offset broadband', () => {
    const x = gaussian(N, 13), y = shapeCircular(x, 240, undefined, FS, Math.PI / 3), n = gaussian(N, 14, 0.1);
    for (let i = 0; i < N; i++) y[i] += n[i];
    const s = crossSpectra(x, y, FS, { size: 8192 });
    const p = phaseSlopeDelay(s, { band: [200, 2000], coarseSeconds: 0.005 });
    expect(Math.abs(p.samples - 240)).toBeLessThan(0.05);
    expect(p.phase0).toBeCloseTo(Math.PI / 3, 2);
  });
});
