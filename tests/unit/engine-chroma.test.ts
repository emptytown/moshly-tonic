import { describe, expect, it } from 'vitest';
import { meanChroma } from '../../src/analysis/chroma';
import { DEFAULT_OWN_CHROMA, explainFrame, extractChromaOwn } from '../../src/mcore/core/chroma';
import { SR, chord, sine } from '../helpers/synth';

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const share = (c: number[], pcs: number[]) => pcs.reduce((a, p) => a + c[p % 12], 0) / (c.reduce((a, b) => a + b, 0) || 1);
const mean = (f: ReturnType<typeof extractChromaOwn>) => meanChroma(f.chroma, f.energy);
const argmax = (v: ArrayLike<number>) => Array.from(v).indexOf(Math.max(...Array.from(v)));

describe('own chroma: explaining peaks by their fundamentals', () => {
  it('a C major chord with 4 harmonics per note puts (almost) all energy on C, E and G', () => {
    const f = extractChromaOwn(chord([hz(60), hz(64), hz(67)], 6), SR);
    expect(share(mean(f), [0, 4, 7])).toBeGreaterThan(0.95);
  });
  it('does not let the 3rd harmonic of a single note leak into the pitch class a fifth above', () => {
    const f = extractChromaOwn(chord([hz(48)], 6), SR); // C3 with harmonics at C, C, G, C
    const c = mean(f);
    expect(c[0] / c.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.9);
  });
  it('cancelHarmonics = 16 stops the 9th..12th partials of a rich note being credited to a wrong fundamental (G from C: partials 9 and 12 look like harmonics 6 and 8 of G)', () => {
    // C3 with 12 partials, amplitude 1/sqrt(h): exact frequencies, so no estimation error is involved.
    const f = Float64Array.from({ length: 12 }, (_, i) => hz(48) * (i + 1)), m = Float64Array.from(f, (_, i) => (1 / Math.sqrt(i + 1)) ** 0.5);
    const share0 = (o: typeof DEFAULT_OWN_CHROMA) => { const [c] = explainFrame(f, m, 0, o); return c[0] / Array.from(c).reduce((a, b) => a + b, 0); };
    expect(share0({ ...DEFAULT_OWN_CHROMA, cancelHarmonics: 16 })).toBeGreaterThan(0.99);
    expect(share0(DEFAULT_OWN_CHROMA)).toBeLessThan(0.9); // documents the default's leak: 15 % on G
  });
  it('a pure 440 Hz sine is an A', () => expect(argmax(mean(extractChromaOwn(sine(440, 4), SR)))).toBe(9));
  it('follows the tuning: a chord 30 cents sharp is still C, E, G and the offset is measured', () => {
    const k = 2 ** (30 / 1200);
    const f = extractChromaOwn(chord([hz(60) * k, hz(64) * k, hz(67) * k], 6), SR);
    expect(share(mean(f), [0, 4, 7])).toBeGreaterThan(0.9);
    expect(Math.abs(f.tuningCents - 30)).toBeLessThan(8);
  });
  it('bass chroma isolates the low register', () => {
    const x = chord([hz(36), hz(60), hz(64), hz(67)], 6); // C2 bass under a C major chord
    const f = extractChromaOwn(x, SR);
    const bass = meanChroma(f.bass, f.energy);
    expect(argmax(bass)).toBe(0);
    expect(bass[0] / bass.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.8);
  });
  it('silence gives empty chroma and no tuning offset', () => {
    const f = extractChromaOwn(new Float32Array(SR * 2), SR);
    expect(f.chroma.every((c) => c.every((v) => v === 0))).toBe(true);
    expect(f.tuningCents).toBe(0);
  });
  it('explainFrame returns nothing for a frame without peaks', () => {
    const [c] = explainFrame(new Float64Array(0), new Float64Array(0), 0, DEFAULT_OWN_CHROMA);
    expect(Array.from(c)).toEqual(new Array(12).fill(0));
  });
});

describe('low register and resolution options (off by default)', () => {
  const sr = 44100, secs = 3, n = sr * secs;
  /** E1 (41.2 Hz) and F1 (43.65 Hz): 2.45 Hz apart, less than one 5.4 Hz bin of the 8192-point frame. Each with 6 partials. */
  const x = new Float32Array(n);
  for (const f0 of [41.2034, 43.6535]) for (let h = 1; h <= 6; h++) for (let i = 0; i < n; i++) x[i] += (0.2 / h) * Math.sin((2 * Math.PI * f0 * h * i) / sr);
  const bassShare = (o: Record<string, number>) => { const f = extractChromaOwn(x, sr, () => {}, { tune: false, ...o }); const b = f.bass.reduce((a, v) => a.map((s, k) => s + v[k]), new Array(12).fill(0)); const t = b.reduce((a: number, v: number) => a + v, 0) || 1; return { E: b[4] / t, F: b[5] / t }; };
  it('a long bass frame resolves two low notes a semitone apart that the short frame merges', () => {
    const long = bassShare({ bassFftSize: 32768, bassSplitHz: 160 });
    expect(Math.min(long.E, long.F)).toBeGreaterThan(0.25);
  });
  it('the defaults are unchanged by the new options', () => {
    const a = extractChromaOwn(x, sr), b = extractChromaOwn(x, sr, () => {}, { bassFftSize: 0, minToleranceCents: 0 });
    expect(b.chroma.map((v) => Array.from(v))).toEqual(a.chroma.map((v) => Array.from(v)));
  });
});
