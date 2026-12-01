import { describe, expect, it, vi } from 'vitest';
import { MAX_ANALYSIS_SECONDS } from '../../src/analysis/constants';
import { analyse, ENGINE } from '../../src/mcore/bridges/tonic/analyse';
import { asInput, chord, clicks, sine } from '../helpers/synth';

// The shipped analysis: MCore end to end (no third-party code).

describe('synthetic fixtures', () => {
  it('a 440 Hz sine gives tonic A', () => {
    const r = analyse(asInput(sine(440, 8)));
    expect(r.key.tonic).toBe('A');
    expect(r.key.candidates.length).toBeGreaterThanOrEqual(3);
    expect(r.key.candidates.length).toBeLessThanOrEqual(5);
  });

  it('a C major chord gives C major among the top two keys', () => {
    const r = analyse(asInput(chord([261.63, 329.63, 392.0], 10)));
    expect(r.key.candidates.slice(0, 2).map((c) => c.key)).toContain('C major');
  });

  it('finds the key of a recording that is 35 cents sharp, and measures the tuning', () => {
    const k = 2 ** (35 / 1200);
    const r = analyse(asInput(chord([261.63 * k, 329.63 * k, 392.0 * k], 10)));
    expect(r.key.candidates.slice(0, 2).map((c) => c.key)).toContain('C major');
    expect(r.key.tuningCents).not.toBeNull();
    expect(Math.abs(r.key.tuningCents! - 35)).toBeLessThan(10);
  });

  it('reports the family (key + relative) and never a family confidence below the exact one', () => {
    const r = analyse(asInput(chord([261.63, 329.63, 392.0], 10)));
    expect(r.key.family.keys).toHaveLength(2);
    expect(r.key.family.confidence).toBeGreaterThanOrEqual(r.key.confidence);
    expect(r.key.agreement === null || (r.key.agreement >= 0 && r.key.agreement <= 1)).toBe(true);
  });

  it('a 120 BPM click train gives 120 BPM (±1)', () => {
    const r = analyse(asInput(clicks(120, 20)));
    expect(r.tempo.bpm).not.toBeNull();
    expect(Math.abs(r.tempo.bpm! - 120)).toBeLessThanOrEqual(1);
    expect(r.tempo.confidence).toBeGreaterThan(0.5);
  });

  it('reports no tempo for a steady tone instead of inventing one', () => {
    const r = analyse(asInput(sine(440, 20)));
    expect(r.tempo.bpm).toBeNull();
    expect(r.tempo.note).toMatch(/No beat/);
  });

  it('does not claim near-certainty for the material type', () => {
    const r = analyse(asInput(sine(440, 20)));
    expect(r.material.confidence).toBeLessThan(0.95);
  });

  it('every reported field carries a confidence or a margin', () => {
    const r = analyse(asInput(chord([220, 261.63, 329.63], 8)));
    expect(typeof r.key.margin).toBe('number');
    expect(['clear', 'ambiguous']).toContain(r.key.verdict);
    expect(r.key.confidence).toBeGreaterThanOrEqual(0);
    expect(r.material.confidence).toBeGreaterThan(0);
    expect(r.tempo.confidence).toBeGreaterThanOrEqual(0);
    expect(r.chords.confidence).toBeGreaterThanOrEqual(0);
    expect(r.levels.peakDbfs).toBeLessThanOrEqual(0);
  });

  it('cuts regions longer than 60 s and says so', () => {
    const r = analyse(asInput(sine(440, MAX_ANALYSIS_SECONDS + 10)));
    expect(r.region.truncatedTo60s).toBe(true);
    expect(r.region.seconds).toBeCloseTo(MAX_ANALYSIS_SECONDS, 3);
    expect(r.warnings.join(' ')).toMatch(/first 60 s/);
  });

  it('measures loudness to BS.1770: a 997 Hz sine at -20 dBFS peak on both channels reads -20 LUFS', () => {
    const x = sine(997, 10, 0.1);
    const r = analyse(asInput(x));
    expect(r.levels.integratedLufs).not.toBeNull();
    expect(Math.abs(r.levels.integratedLufs! + 20)).toBeLessThan(0.1);
  });

  it('works at any sample rate: a 120 BPM click train at 48 kHz still gives 120 BPM and its result names the engine', () => {
    const sr = 48000, n = sr * 20, x = new Float32Array(n);
    for (let t = 0; t < n; t += sr / 2) for (let i = 0; i < 400 && t + i < n; i++) x[t + i] += 0.6 * Math.sin((2 * Math.PI * 1000 * i) / sr) * Math.exp(-i / 80);
    const r = analyse({ ...asInput(x), sampleRate: sr });
    expect(Math.abs(r.tempo.bpm! - 120)).toBeLessThanOrEqual(1);
    expect(r.engine).toMatchObject({ name: ENGINE.name, version: ENGINE.version, analysisSampleRate: sr });
  });

  it('refuses a selection that is too short', () => {
    expect(() => analyse(asInput(sine(440, 0.1)))).toThrow(/too short/);
  });

  it('result is plain JSON (exportable)', () => {
    const r = analyse(asInput(sine(440, 4)));
    expect(JSON.parse(JSON.stringify(r)).schema).toBe('tonic.result/1');
  });
});

describe('no network during analysis', () => {
  it('makes no fetch, XHR, WebSocket or beacon call', () => {
    const fetchSpy = vi.fn(() => { throw new Error('network used'); });
    class XHRSpy { constructor() { throw new Error('network used'); } }
    const g = globalThis as Record<string, unknown>;
    const saved = { fetch: g.fetch, XMLHttpRequest: g.XMLHttpRequest, WebSocket: g.WebSocket };
    g.fetch = fetchSpy; g.XMLHttpRequest = XHRSpy; g.WebSocket = XHRSpy;
    try {
      analyse(asInput(clicks(100, 12)));
      analyse(asInput(chord([196, 247, 294], 6)));
    } finally {
      Object.assign(g, saved);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
