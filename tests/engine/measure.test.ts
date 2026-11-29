// Measurement core of the Tonic engine (LINEOUT): every value is checked against a virtual rig with known delays and filters.
import { describe, expect, it } from 'vitest';
import {
  FFT, TransferAnalyzer, transfer, band, arrival, findDelay, readPair, readOne, recommendAlignment, findCancellations,
  steadyState, wrapPi, toDeg, confidence, parseCalibration, calibrationAt, applyCalibration, PinkNoise, type TransferResult,
} from '../../engine/src/index';
import { add, delay, filter, pink, sub, white } from '../helpers/room';

const SR = 48000;

/** Runs a dual-channel measurement over whole signals, 50 % overlap. */
function measure(ref: Float64Array, mic: Float64Array, n = 16384, compensation = 0): TransferResult {
  const t = new TransferAnalyzer(SR, n);
  const c = Math.round(compensation * SR);
  for (let o = c; o + n <= ref.length; o += n / 2) t.push(ref, mic, o - c, o);
  return t.snapshot(compensation);
}

describe('FFT', () => {
  it('matches a direct DFT and inverts exactly', () => {
    const n = 64, re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) { re[i] = Math.sin(i * 1.3) + 0.2 * i; im[i] = Math.cos(i * 0.7); }
    const x = re.slice(), y = im.slice();
    const f = new FFT(n);
    f.forward(re, im);
    for (const k of [0, 1, 5, 31, 32, 63]) {
      let sr = 0, si = 0;
      for (let i = 0; i < n; i++) { const a = (-2 * Math.PI * k * i) / n; sr += x[i] * Math.cos(a) - y[i] * Math.sin(a); si += x[i] * Math.sin(a) + y[i] * Math.cos(a); }
      expect(re[k]).toBeCloseTo(sr, 9); expect(im[k]).toBeCloseTo(si, 9);
    }
    f.inverse(re, im);
    for (let i = 0; i < n; i++) { expect(re[i]).toBeCloseTo(x[i], 12); expect(im[i]).toBeCloseTo(y[i], 12); }
  });
  it('rejects sizes that are not powers of two', () => { expect(() => new FFT(1000)).toThrow(); });
});

describe('PinkNoise', () => {
  it('falls 3 dB per octave and sits around −15 dBFS RMS', () => {
    const x = pink(SR * 4);
    let s = 0; for (const v of x) s += v * v;
    const rmsDb = 10 * Math.log10(s / x.length);
    expect(rmsDb).toBeGreaterThan(-18); expect(rmsDb).toBeLessThan(-12);
    const r = measure(x, x); // auto-spectrum through Gxx
    const lvl = (f: number) => { let e = 0; for (let k = Math.round(f / r.binHz / 1.41); k <= Math.round((f * 1.41) / r.binHz); k++) e += r.gxx[k]; return 10 * Math.log10(e); };
    expect(lvl(100) - lvl(1000)).toBeGreaterThan(-1); // equal energy per octave
    expect(lvl(100) - lvl(1000)).toBeLessThan(1);
  });
});

describe('TransferAnalyzer', () => {
  const ref = pink(SR * 6);
  it('reads a pure delay and gain: |H|, phase, coherence and arrival', () => {
    const d = 240; // 5 ms
    const r = measure(ref, delay(ref, d, 0.5));
    const h = transfer(r);
    const k = Math.round(1000 / r.binHz), f = k * r.binHz;
    expect(h.mag[k]).toBeCloseTo(0.5, 2);
    expect(Math.abs(toDeg(wrapPi(h.phase[k] + 2 * Math.PI * f * (d / SR))))).toBeLessThan(1); // 1° at 1 kHz = 2.8 µs
    expect(h.coherence[k]).toBeGreaterThan(0.97);
    const a = arrival(r);
    expect(Math.abs(a.seconds - d / SR) * 1000).toBeLessThan(0.01);
    expect(a.polarity).toBe(1);
    expect(a.peakRatio).toBeGreaterThan(20);
  });
  it('sees a polarity inversion', () => {
    expect(arrival(measure(ref, delay(ref, 100, -1))).polarity).toBe(-1);
  });
  it('keeps H unbiased by microphone noise; coherence falls with it', () => {
    const r = measure(ref, add(delay(ref, 48, 0.5), white(ref.length, 0.2)));
    const b = band(r, 1000, { fraction: 6 });
    expect(b.mag).toBeCloseTo(0.5, 1);
    expect(b.coherence).toBeLessThan(0.9);
    expect(b.coherence).toBeGreaterThan(0.05);
  });
  it('reads no relationship when the microphone hears something else', () => {
    const r = measure(ref, pink(ref.length, 99));
    expect(band(r, 200, { fraction: 3 }).coherence).toBeLessThan(0.2);
  });
  it('band() removes the compensation: phase is that of the true path', () => {
    const d = 4800; // 100 ms, longer than half the FFT
    const mic = delay(ref, d);
    const r = measure(ref, mic, 16384, 0.1);
    const b = band(r, 80, { fraction: 24, delay: -0.1 }); // origin at 100 ms → zero phase
    expect(Math.abs(toDeg(b.phase))).toBeLessThan(1);
    expect(b.coherence).toBeGreaterThan(0.97);
    expect(Math.abs(arrival(r).seconds - 0.1) * 1000).toBeLessThan(0.01);
  });
});

describe('findDelay', () => {
  it('finds a 123.4 ms delay to the sample, through a subwoofer response', () => {
    const ref = pink(SR * 2);
    const mic = add(delay(filter(ref, ...sub(SR)), 5923, 0.3), white(ref.length, 0.01));
    const e = findDelay(ref, mic, SR, { maxLag: 0.5, fmin: 30, fmax: 120 });
    expect(Math.abs(e.seconds - 5923 / SR) * 1000).toBeLessThan(8); // band-limited: includes the sub's own group delay (a few ms)
    const broadband = findDelay(ref, add(delay(ref, 5923, 0.3), white(ref.length, 0.01)), SR, { maxLag: 0.5 });
    expect(broadband.samples).toBe(5923);
    expect(broadband.peakRatio).toBeGreaterThan(8);
  });
});

describe('Two-source alignment', () => {
  const ref = pink(SR * 10, 3);
  const subA = (d: number, g = 1) => delay(filter(ref, ...sub(SR)), d, g);
  const noise = () => white(ref.length, 0.002, 11);
  const dA = 480, dB = 682; // 10 ms and 14.208 ms: B arrives 4.208 ms later
  const A = measure(ref, add(subA(dA), noise()), 32768);
  const B = measure(ref, add(subA(dB, 0.8), noise()), 32768);

  it('reads the phase difference and interaction at 80 Hz exactly', () => {
    const p = readPair(A, B, 80);
    const expected = toDeg(wrapPi(-2 * Math.PI * 80 * ((dB - dA) / SR)));
    expect(p.phaseDiffDeg).toBeCloseTo(expected, 0);
    expect(p.b.mag / p.a.mag).toBeCloseTo(0.8, 2);
    expect(p.coherence).toBeGreaterThan(0.95);
    expect(p.interaction).toBe('cancelling'); // ~121° with B at 0.8: |A+B| = 0.90·|A|, quieter than A alone
  });
  it('predicts the measured sum (A + B vs AB)', () => {
    const AB = measure(ref, add(subA(dA), subA(dB, 0.8), noise()), 32768);
    for (const f of [40, 63, 80, 100]) {
      const p = readPair(A, B, f), m = readOne(AB, f);
      expect(m.mag / p.sum.mag, `${f} Hz`).toBeCloseTo(1, 1);
      expect(Math.abs(toDeg(wrapPi(m.phase - p.sum.phase))), `${f} Hz`).toBeLessThan(2);
    }
  });
  it('recommends delaying A by the arrival difference', () => {
    const r = recommendAlignment(A, B, { fmin: 30, fmax: 120 });
    expect((r.arrivalB - r.arrivalA) * 1000).toBeCloseTo(((dB - dA) / SR) * 1000, 1);
    expect(r.change * 1000).toBeCloseTo((-(dB - dA) / SR) * 1000, 1); // negative: add to A
    expect(r.invertB).toBe(false);
    expect(r.afterDb).toBeGreaterThan(-0.1);
    expect(r.beforeDb).toBeLessThan(-1);
    // Applying it: the pair now reinforces across the band.
    for (const f of [40, 63, 80, 100]) {
      const p = readPair(A, B, f, { a: { delay: -r.change } });
      expect(Math.abs(p.phaseDiffDeg), `${f} Hz`).toBeLessThan(2);
      expect(p.interaction).toBe('reinforcing');
    }
  });
  it('recommends a polarity inversion when one sub is wired backwards', () => {
    const Binv = measure(ref, add(subA(dA, -1), noise()), 32768);
    const r = recommendAlignment(A, Binv, { fmin: 30, fmax: 120 });
    expect(r.invertB).toBe(true);
    expect(Math.abs(r.change) * 1000).toBeLessThan(0.05);
    expect(readPair(A, Binv, 63).interaction).toBe('cancelling');
  });
  it('finds the measured cancellation of two subs half a period apart at 80 Hz', () => {
    const half = Math.round(SR / 160); // 6.25 ms
    const B2 = measure(ref, add(subA(dA + half), noise()), 32768);
    const AB = measure(ref, add(subA(dA), subA(dA + half), noise()), 32768);
    const c = findCancellations(A, B2, AB, { fmin: 30, fmax: 120, origin: 0.01 });
    expect(c.length).toBeGreaterThan(0);
    expect(c[0].basis).toBe('measured');
    expect(Math.abs(c[0].f - 80)).toBeLessThan(4);
    expect(c[0].depthDb).toBeLessThan(-15);
  });
  it('draws the steady-state waveform of a response', () => {
    const w = steadyState(2, -Math.PI / 2, 50, [0, 0.005]);
    expect(w[0]).toBeCloseTo(0, 9); expect(w[1]).toBeCloseTo(2, 9);
  });
  it('rates confidence from coherence and averaging', () => {
    expect(confidence(0.99, 3)).toBe('low');
    expect(confidence(0.95, 20)).toBe('high');
    expect(confidence(0.75, 20)).toBe('medium');
    expect(confidence(0.4, 20)).toBe('low');
  });
});

describe('Microphone calibration', () => {
  const file = '"Sens Factor =-1.23dB, SERNO: 7001234"\n10\t-3.0\n100 0.0\n1000, 0.5\n10000 3.0\n';
  it('parses miniDSP-style files and interpolates in log frequency', () => {
    const cal = parseCalibration(file);
    expect(cal.sensitivityDb).toBe(-1.23);
    expect(cal.points).toHaveLength(4);
    expect(calibrationAt(cal, Math.sqrt(10 * 100)).db).toBeCloseTo(-1.5, 6);
    expect(calibrationAt(cal, 5).db).toBe(-3);
  });
  it('removes the microphone response from a measurement', () => {
    const ref = new Float64Array(SR * 2); new PinkNoise(5).fill(ref);
    const cal = parseCalibration('20 3\n20000 3\n'); // a mic reading 3 dB hot everywhere
    const r = measure(ref, delay(ref, 0, 10 ** (3 / 20)));
    expect(band(applyCalibration(r, cal), 1000).mag).toBeCloseTo(1, 3);
  });
});
