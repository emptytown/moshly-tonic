import { describe, expect, it } from 'vitest';
import { OCTAVE_RATIO, bandPowers, energyShares, fractionalOctaveBands } from '../../src/mcore/core/spl/bands';
import { analyticWeightingPower } from '../../src/mcore/core/spl/weighting';
import { meanSquare } from '../../src/mcore/core/spl/levels';

const FS = 48000;
const sine = (f: number, amp: number, secs: number) => Float64Array.from({ length: Math.round(secs * FS) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / FS));
/** Deterministic white noise (LCG + Box-Muller), so the test is repeatable. */
function noise(n: number, seed = 1): Float64Array {
  let s = seed >>> 0; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
  return Float64Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r()) * 0.1);
}

describe('IEC 61260 base-10 band layout', () => {
  it('third octaves 10 Hz-20 kHz: 34 bands, centres 10^(n/10), nominal labels, contiguous edges G^(+-1/6)', () => {
    const b = fractionalOctaveBands(3);
    expect(b.length).toBe(34);
    expect(b.map((x) => x.nominal)).toEqual([10, 12.5, 16, 20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]);
    b.forEach((x, i) => {
      expect(x.centre).toBeCloseTo(10 ** ((10 + i) / 10), 9);
      expect(x.upper / x.lower).toBeCloseTo(OCTAVE_RATIO ** (1 / 3), 12);
      expect(Math.sqrt(x.lower * x.upper)).toBeCloseTo(x.centre, 9);
      if (i) expect(x.lower).toBeCloseTo(b[i - 1].upper, 9);
    });
    expect(b[20].centre).toBe(1000);
  });
  it('octaves: 31.5 Hz-16 kHz centres 1000 G^x, edges G^(+-1/2)', () => {
    const b = fractionalOctaveBands(1, 30, 17000);
    expect(b.map((x) => x.nominal)).toEqual([31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
    for (const x of b) expect(x.upper / x.lower).toBeCloseTo(OCTAVE_RATIO, 12);
    expect(b[5].centre).toBe(1000);
  });
});

describe('FFT band powers', () => {
  it('a 1 kHz sine of amplitude 1 puts 0.5 (its mean square) in the 1 kHz third octave, and nothing much elsewhere', () => {
    const bands = bandPowers(sine(1000, 1, 2), FS);
    const k = bands.findIndex((b) => b.nominal === 1000);
    expect(bands[k].power).toBeCloseTo(0.5, 3);
    const rest = bands.reduce((s, b, i) => s + (i === k ? 0 : b.power), 0);
    expect(rest).toBeLessThan(1e-6);
  });
  it('white noise: band powers add up to the mean square and grow ~1 dB per third octave (power proportional to bandwidth)', () => {
    const x = noise(FS * 4);
    const bands = bandPowers(x, FS, { fmin: 20, fmax: 20000 });
    const sum = bands.reduce((s, b) => s + b.power, 0);
    expect(sum / meanSquare(x)).toBeGreaterThan(0.8); // 22.4 Hz .. 22.4 kHz of 0 .. 24 kHz
    expect(sum / meanSquare(x)).toBeLessThan(1);
    const i1 = bands.findIndex((b) => b.nominal === 1000), i2 = bands.findIndex((b) => b.nominal === 10000);
    expect(10 * Math.log10(bands[i2].power / bands[i1].power)).toBeCloseTo(10, 0);
  });
  it('A-weighting per bin: a 100 Hz sine reads 19.1 dB lower in its band', () => {
    const x = sine(100, 1, 2);
    const z = bandPowers(x, FS).find((b) => b.nominal === 100)!, a = bandPowers(x, FS, { weighting: 'A' }).find((b) => b.nominal === 100)!;
    expect(10 * Math.log10(a.power / z.power)).toBeCloseTo(10 * Math.log10(analyticWeightingPower('A', 100)), 1);
  });
  it('reports how many bins each band got (low bands are thin), and refuses blocks shorter than the FFT', () => {
    const bands = bandPowers(sine(1000, 1, 1), FS, { fftSize: 8192 });
    expect(bands[0].bins).toBeLessThanOrEqual(1); // 10 Hz band is 2.3 Hz wide, bins are 5.9 Hz apart
    const b1k = bands.find((b) => b.nominal === 1000)!, df = FS / 8192;
    expect(b1k.bins).toBe(Array.from({ length: 4097 }, (_, k) => k * df).filter((f) => f >= b1k.lower && f < b1k.upper).length); // 39
    expect(b1k.bins).toBe(39);
    expect(() => bandPowers(new Float64Array(100), FS)).toThrow(RangeError);
  });
  it('energy shares sum to 1, accept numbers or band objects, and are all 0 for silence', () => {
    expect(energyShares([1, 1, 2])).toEqual([0.25, 0.25, 0.5]);
    expect(energyShares([{ power: 3 }, { power: 1 }])).toEqual([0.75, 0.25]);
    expect(energyShares([0, 0])).toEqual([0, 0]);
    const p = energyShares(bandPowers(noise(FS), FS, { weighting: 'A' }));
    expect(p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
  });
});
