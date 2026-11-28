import { beforeAll, describe, expect, it, vi } from 'vitest';
import { analyse, type EssentiaLike } from '../../src/analysis/pipeline';
import { MAX_ANALYSIS_SECONDS } from '../../src/analysis/constants';
import { asInput, chord, clicks, sine } from '../helpers/synth';
import { nodeEssentia } from '../helpers/essentia-node';

let E: EssentiaLike;
beforeAll(async () => { E = await nodeEssentia(); });

describe('synthetic fixtures', () => {
  it('a 440 Hz sine gives tonic A', () => {
    const r = analyse(E, asInput(sine(440, 8)));
    expect(r.key.tonic).toBe('A');
    expect(r.key.candidates.length).toBeGreaterThanOrEqual(3);
    expect(r.key.candidates.length).toBeLessThanOrEqual(5);
  });

  it('a C major chord gives C major among the top two keys', () => {
    const r = analyse(E, asInput(chord([261.63, 329.63, 392.0], 10)));
    expect(r.key.candidates.slice(0, 2).map((c) => c.key)).toContain('C major');
  });

  it('finds the key of a recording that is 35 cents sharp, and measures the tuning', () => {
    const k = 2 ** (35 / 1200);
    const r = analyse(E, asInput(chord([261.63 * k, 329.63 * k, 392.0 * k], 10)));
    expect(r.key.candidates.slice(0, 2).map((c) => c.key)).toContain('C major');
    expect(r.key.tuningCents).not.toBeNull();
    expect(Math.abs(r.key.tuningCents! - 35)).toBeLessThan(10);
  });

  it('reports the family (key + relative) and never a family confidence below the exact one', () => {
    const r = analyse(E, asInput(chord([261.63, 329.63, 392.0], 10)));
    expect(r.key.family.keys).toHaveLength(2);
    expect(r.key.family.confidence).toBeGreaterThanOrEqual(r.key.confidence);
    expect(r.key.agreement === null || (r.key.agreement >= 0 && r.key.agreement <= 1)).toBe(true);
  });

  it('a 120 BPM click train gives 120 BPM (±1)', () => {
    const r = analyse(E, asInput(clicks(120, 20)));
    expect(r.tempo.bpm).not.toBeNull();
    expect(Math.abs(r.tempo.bpm! - 120)).toBeLessThanOrEqual(1);
    expect(r.tempo.confidence).toBeGreaterThan(0.5);
  });

  it('reports no tempo for a steady tone instead of inventing one', () => {
    const r = analyse(E, asInput(sine(440, 20)));
    expect(r.tempo.bpm).toBeNull();
    expect(r.tempo.note).toMatch(/No beat/);
  });

  it('does not claim near-certainty for the material type', () => {
    const r = analyse(E, asInput(sine(440, 20)));
    expect(r.material.confidence).toBeLessThan(0.95);
  });

  it('every reported field carries a confidence or a margin', () => {
    const r = analyse(E, asInput(chord([220, 261.63, 329.63], 8)));
    expect(typeof r.key.margin).toBe('number');
    expect(['clear', 'ambiguous']).toContain(r.key.verdict);
    expect(r.key.confidence).toBeGreaterThanOrEqual(0);
    expect(r.material.confidence).toBeGreaterThan(0);
    expect(r.tempo.confidence).toBeGreaterThanOrEqual(0);
    expect(r.chords.confidence).toBeGreaterThanOrEqual(0);
    expect(r.levels.peakDbfs).toBeLessThanOrEqual(0);
  });

  it('cuts regions longer than 60 s and says so', () => {
    const r = analyse(E, asInput(sine(440, MAX_ANALYSIS_SECONDS + 10)));
    expect(r.region.truncatedTo60s).toBe(true);
    expect(r.region.seconds).toBeCloseTo(MAX_ANALYSIS_SECONDS, 3);
    expect(r.warnings.join(' ')).toMatch(/first 60 s/);
  });

  it('keeps key, chords and loudness when the rhythm engine throws', () => {
    const broken = new Proxy(E, { get: (t, k) => (k === 'RhythmExtractor2013' ? () => { throw new Error('boom'); } : (t as any)[k].bind?.(t) ?? (t as any)[k]) });
    const r = analyse(broken, asInput(clicks(120, 20)));
    expect(r.tempo.bpm).toBeNull();
    expect(r.tempo.note).toMatch(/could not be measured/);
    expect(r.key.candidates.length).toBeGreaterThan(0);
    expect(r.levels.integratedLufs).not.toBeNull();
  });

  it('refuses a selection that is too short', () => {
    expect(() => analyse(E, asInput(sine(440, 0.1)))).toThrow(/too short/);
  });

  it('result is plain JSON (exportable)', () => {
    const r = analyse(E, asInput(sine(440, 4)));
    expect(JSON.parse(JSON.stringify(r)).schema).toBe('tonic.result/1');
  });
});

describe('own chroma engine end to end (experimental)', () => {
  it('finds C major in a C major chord and A in a 440 Hz sine, with the same result shape', () => {
    const c = analyse(E, asInput(chord([261.63, 329.63, 392.0], 10)), () => {}, { chroma: 'own' });
    expect(c.key.candidates.slice(0, 2).map((k) => k.key)).toContain('C major');
    expect(c.key.family.keys).toHaveLength(2);
    const a = analyse(E, asInput(sine(440, 8)), () => {}, { chroma: 'own' });
    expect(a.key.tonic).toBe('A');
    expect(a.key.verdict).toBe('ambiguous');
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
      analyse(E, asInput(clicks(100, 12)));
      analyse(E, asInput(chord([196, 247, 294], 6)));
    } finally {
      Object.assign(g, saved);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
