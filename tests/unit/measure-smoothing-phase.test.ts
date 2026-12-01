import { describe, expect, it } from 'vitest';
import { smoothPower, smoothComplex } from '../../src/mcore/core/measure/smoothing';
import { minimumPhase, excessPhase, groupDelay, splitEqable } from '../../src/mcore/core/measure/phase';
import { peaking, response } from './measure-signals';

const FS = 48000, SIZE = 16384, BINS = SIZE / 2 + 1, BIN_HZ = FS / SIZE;
const db = (x: number) => 20 * Math.log10(x);
const deg = (r: number) => (r * 180) / Math.PI;

/** H(f) on the analysis grid from a per-frequency complex function. */
function grid(fn: (f: number) => [number, number]) {
  const re = new Float64Array(BINS), im = new Float64Array(BINS);
  for (let k = 0; k < BINS; k++) [re[k], im[k]] = fn(k * BIN_HZ);
  return { re, im };
}
/** Direct sound plus one reflection of relative level a arriving tau seconds later: a comb filter. */
const comb = (a: number, tau: number) => grid((f) => [1 + a * Math.cos(2 * Math.PI * f * tau), -a * Math.sin(2 * Math.PI * f * tau)]);
const mul = (p: [number, number], q: [number, number]): [number, number] => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const delay = (f: number, d: number): [number, number] => [Math.cos(2 * Math.PI * f * d), -Math.sin(2 * Math.PI * f * d)];
const eq1 = peaking(1000, 9, 2, FS), eq2 = peaking(120, -6, 1, FS);
const minPhaseSystem = (f: number) => mul(response(eq1.b, eq1.a, f, FS), response(eq2.b, eq2.a, f, FS));

describe('fractional-octave smoothing on a comb filter (a = 0.8, 1 ms reflection: notches every 1 kHz)', () => {
  const a = 0.8, H = comb(a, 0.001);
  const mag = new Float64Array(BINS); for (let k = 0; k < BINS; k++) mag[k] = Math.hypot(H.re[k], H.im[k]);
  const target = Math.sqrt(1 + a * a); // power average of |1 + a e^{-iθ}|² over whole periods

  it('power smoothing fills the notches to sqrt(1 + a²) at high frequency, finer fractions keep more of the comb', () => {
    const dev: Record<number, number> = {};
    for (const b of [3, 6, 12, 24, 48]) {
      const s = smoothPower(mag, b); let m = 0;
      for (let k = Math.ceil(10000 / BIN_HZ); k <= 20000 / BIN_HZ; k++) m = Math.max(m, Math.abs(db(s[k] / target)));
      dev[b] = m;
    }
    let raw = 0; for (let k = Math.ceil(10000 / BIN_HZ); k <= 20000 / BIN_HZ; k++) raw = Math.max(raw, Math.abs(db(mag[k] / target)));
    console.log(`comb 10–20 kHz, max deviation from sqrt(1+a²): raw ${raw.toFixed(2)} dB, ` + [3, 6, 12, 24, 48].map((b) => `1/${b} ${dev[b].toFixed(2)} dB`).join(', '));
    // theory: the power average of 1 + a² + 2a·cos(2πfτ) over a window W Hz wide departs from 1 + a² by at most
    // δ = 2a / ((1 + a²)·π·W·τ) in relative power, i.e. −10·log10(1 − δ) dB on the low side; at 10 kHz the 1/3-octave
    // window is 2.32 kHz (2.3 teeth), a bound of ≈ 0.63 dB, and it only shrinks higher up
    const W = 10000 * (Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6)), bound = -10 * Math.log10(1 - (2 * a) / ((1 + a * a) * Math.PI * W * 0.001));
    console.log(`1/3-octave theory bound at 10 kHz ${bound.toFixed(3)} dB`);
    expect(dev[3]).toBeLessThan(bound);
    expect(dev[3]).toBeLessThan(dev[6]); expect(dev[6]).toBeLessThan(dev[12]); expect(dev[12]).toBeLessThan(dev[24]); expect(dev[24]).toBeLessThan(dev[48]);
    expect(dev[48]).toBeGreaterThan(5); // 1/48 octave at 10 kHz is 144 Hz wide, much narrower than the 1 kHz teeth
  });

  it('a 1/48-octave window keeps a notch (4.5 kHz) deep, 1/3 octave (≈ one tooth wide there) fills it in', () => {
    const k = Math.round(4500 / BIN_HZ), kp = Math.round(5000 / BIN_HZ);
    const fine = smoothPower(mag, 48), coarse = smoothPower(mag, 3);
    const depthFine = db(fine[kp] / fine[k]), depthCoarse = db(coarse[kp] / coarse[k]), depthRaw = db(mag[kp] / mag[k]);
    console.log(`notch depth at 4.5 kHz re 5 kHz: raw ${depthRaw.toFixed(1)} dB, 1/48 ${depthFine.toFixed(1)} dB, 1/3 ${depthCoarse.toFixed(1)} dB`);
    expect(depthFine).toBeGreaterThan(15);
    expect(depthCoarse).toBeLessThan(depthFine - 5);
  });

  it('complex smoothing cancels the late reflection: |H| tends to the direct sound (1) at high frequency', () => {
    const c = smoothComplex(H.re, H.im, 3); let m = 0;
    for (let k = Math.ceil(10000 / BIN_HZ); k <= 20000 / BIN_HZ; k++) m = Math.max(m, Math.abs(db(Math.hypot(c.re[k], c.im[k]))));
    console.log(`complex 1/3-octave smoothing 10–20 kHz: max |H| deviation from the direct sound ${m.toFixed(2)} dB`);
    expect(m).toBeLessThan(1.5);
  });

  it('a flat spectrum stays flat under every fraction', () => {
    const flat = new Float64Array(BINS).fill(2);
    for (const b of [3, 6, 12, 24, 48]) { const s = smoothPower(flat, b); for (let k = 0; k < BINS; k += 101) expect(s[k]).toBeCloseTo(2, 12); }
  });
});

describe('minimum phase, excess phase, group delay', () => {
  it('a minimum-phase filter (two peaking biquads) has ~zero excess phase', () => {
    const H = grid(minPhaseSystem);
    const { excess } = excessPhase(H.re, H.im);
    let m = 0; for (let k = 1; k < BINS - 1; k++) m = Math.max(m, Math.abs(deg(excess[k])));
    console.log(`minimum-phase biquads: max |excess phase| ${m.toExponential(2)} deg`);
    expect(m).toBeLessThan(0.1);
  });

  it('a pure delay plus the filter: excess phase is linear with slope = delay, and its group delay equals the delay', () => {
    const d = 0.0025;
    const H = grid((f) => mul(minPhaseSystem(f), delay(f, d)));
    const { excess } = excessPhase(H.re, H.im);
    const gd = groupDelay(excess, BIN_HZ);
    let lin = 0, gdErr = 0;
    for (let k = 1; k < BINS - 1; k++) { lin = Math.max(lin, Math.abs(excess[k] + 2 * Math.PI * k * BIN_HZ * d)); gdErr = Math.max(gdErr, Math.abs(gd[k] - d)); }
    console.log(`delay 2.5 ms + biquads: max deviation of excess phase from −2πfd ${deg(lin).toExponential(2)} deg, max excess group delay error ${(gdErr * 1e9).toFixed(3)} ns`);
    expect(deg(lin)).toBeLessThan(0.1);
    expect(gdErr).toBeLessThan(1e-7);
  });

  it('minimumPhase of a flat magnitude is zero', () => {
    const p = minimumPhase(new Float64Array(BINS).fill(0.3));
    for (let k = 0; k < BINS; k += 97) expect(Math.abs(p[k])).toBeLessThan(1e-12);
  });

  it('EQ decision: minimum-phase filter + delay is EQ-able everywhere, the bulk delay is found', () => {
    const H = grid((f) => mul(minPhaseSystem(f), delay(f, 0.003)));
    const s = splitEqable(H.re, H.im, BIN_HZ, { band: [30, 16000] });
    let inBand = 0, ok = 0; for (let k = 0; k < BINS; k++) if (k * BIN_HZ >= 30 && k * BIN_HZ <= 16000) { inBand++; ok += s.eqable[k]; }
    console.log(`EQ split, biquads + 3 ms: ${ok}/${inBand} bins EQ-able, bulk delay ${(s.bulkDelaySeconds * 1e3).toFixed(6)} ms`);
    expect(ok).toBe(inBand);
    expect(Math.abs(s.bulkDelaySeconds - 0.003)).toBeLessThan(1e-7);
  });

  it('EQ decision: a reflection weaker than the direct sound (a = 0.8) is minimum phase; a louder one (a = 1.25) is not EQ-able at its notches', () => {
    const weak = splitEqable(comb(0.8, 0.001).re, comb(0.8, 0.001).im, BIN_HZ, { band: [100, 10000] });
    const strong = splitEqable(comb(1.25, 0.001).re, comb(1.25, 0.001).im, BIN_HZ, { band: [100, 10000] });
    let inBand = 0, okWeak = 0, okStrong = 0, notchFlagged = 0, notches = 0;
    for (let k = 0; k < BINS; k++) {
      const f = k * BIN_HZ; if (f < 100 || f > 10000) continue;
      inBand++; okWeak += weak.eqable[k]; okStrong += strong.eqable[k];
    }
    for (let f = 500; f < 10000; f += 1000) { notches++; if (!strong.eqable[Math.round(f / BIN_HZ)]) notchFlagged++; }
    let maxRes = 0; for (let k = 0; k < BINS; k++) if (k * BIN_HZ >= 100 && k * BIN_HZ <= 10000) maxRes = Math.max(maxRes, Math.abs(deg(strong.residualExcess[k])));
    console.log(`comb a=0.8: ${okWeak}/${inBand} EQ-able; comb a=1.25: ${okStrong}/${inBand} EQ-able, ${notchFlagged}/${notches} notches flagged, max residual excess ${maxRes.toFixed(1)}° (theory 2·asin(1/a) = ${deg(2 * Math.asin(0.8)).toFixed(1)}°), bulk delay ${(strong.bulkDelaySeconds * 1e3).toFixed(3)} ms`);
    expect(okWeak).toBe(inBand);
    expect(notchFlagged).toBe(notches);
    expect(okStrong).toBeLessThan(inBand);
  });

  it('EQ decision: incoherent bins are never called EQ-able', () => {
    const H = grid(minPhaseSystem), coh = new Float64Array(BINS).fill(0.95);
    for (let k = 1000; k < 1100; k++) coh[k] = 0.3;
    const s = splitEqable(H.re, H.im, BIN_HZ, { coherence: coh });
    for (let k = 1000; k < 1100; k++) expect(s.eqable[k]).toBe(0);
    expect(s.eqable[900]).toBe(1);
  });
});
