import { describe, expect, it } from 'vitest';
import { estimateKey, rankKeys } from '../../src/analysis/key';
import { estimateChords, estimateChordsInKey, progressionOf } from '../../src/analysis/chords';
import { classifyMaterial, barFit } from '../../src/analysis/classify';
import { NOTE_NAMES, SCALES, camelotCode, camelotCompatible, compatibleScales, outOfScaleNotes, suggestByGoal, transpositions, relativeOf, type KeyId } from '../../src/analysis/theory';
import { MOODS, explore, tempoToolbox, relatedKeys } from '../../src/music/explorer';

/** Small seeded PRNG (mulberry32) so a failure reproduces. */
function rng(seed: number) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const KINDS = ['random', 'zero', 'sparse', 'huge', 'tiny', 'negative', 'flat'] as const;
function chroma(r: () => number, kind: (typeof KINDS)[number]): number[] {
  return Array.from({ length: 12 }, () => {
    const x = r();
    switch (kind) { case 'zero': return 0; case 'sparse': return x < 0.8 ? 0 : x; case 'huge': return x * 1e30; case 'tiny': return x * 1e-30; case 'negative': return x - 0.5; case 'flat': return 1; default: return x; }
  });
}
const finite = (x: number) => Number.isFinite(x);
const validKey = (k: KeyId) => Number.isInteger(k.tonic) && k.tonic >= 0 && k.tonic < 12 && (k.mode === 'major' || k.mode === 'minor');

describe('fuzz: key, chords, theory', () => {
  it('estimateKey gives finite, ordered, in-range output for any chroma', () => {
    const r = rng(1);
    for (let n = 0; n < 300; n++) {
      const kind = KINDS[n % KINDS.length];
      const c = chroma(r, kind), bass = chroma(r, KINDS[(n + 3) % KINDS.length]);
      const wins = Array.from({ length: n % 4 }, () => chroma(r, kind));
      const res = estimateKey(c, 5, { bass, windows: wins, bassWindows: wins.map(() => chroma(r, kind)), tuningCents: 0 });
      const ctx = `${kind} #${n}`;
      expect(res.candidates.length, ctx).toBe(5);
      for (const cd of res.candidates) { expect(finite(cd.correlation) && finite(cd.score), ctx).toBe(true); expect(cd.correlation).toBeLessThanOrEqual(1 + 1e-9); expect(cd.correlation).toBeGreaterThanOrEqual(-1 - 1e-9); expect(cd.score).toBeGreaterThanOrEqual(0); expect(cd.score).toBeLessThanOrEqual(1 + 1e-9); expect(validKey(cd), ctx).toBe(true); }
      for (let i = 1; i < 5; i++) expect(res.candidates[i - 1].correlation, ctx).toBeGreaterThanOrEqual(res.candidates[i].correlation);
      for (const x of [res.confidence, res.family.confidence, res.margin, res.family.margin]) expect(finite(x), ctx).toBe(true);
      expect(res.confidence).toBeGreaterThanOrEqual(0); expect(res.confidence).toBeLessThanOrEqual(1);
      expect(res.set.keys.length).toBeGreaterThanOrEqual(1);
      expect(rankKeys(c, bass).length).toBe(24);
    }
  });

  it('chord estimators keep spans contiguous, ordered and valid', () => {
    const r = rng(2);
    for (let n = 0; n < 200; n++) {
      const kind = KINDS[n % KINDS.length];
      const frames = Array.from({ length: n % 70 }, () => chroma(r, kind));
      const fs = [0.046, 0.01, 1, 5][n % 4];
      const key: KeyId = { tonic: n % 12, mode: n % 2 ? 'major' : 'minor' };
      for (const spans of [estimateChords(frames, fs), estimateChordsInKey(frames, fs, key)]) {
        if (!frames.length) { expect(spans).toEqual([]); continue; }
        for (let i = 0; i < spans.length; i++) {
          expect(spans[i].end).toBeGreaterThan(spans[i].start);
          expect(finite(spans[i].start) && finite(spans[i].end)).toBe(true);
          if (i) { expect(spans[i].start).toBeCloseTo(spans[i - 1].end, 9); expect(spans[i].chord).not.toBe(spans[i - 1].chord); }
          expect(spans[i].chord === 'N' || /^[A-G][♯♭]?m?$/.test(spans[i].chord)).toBe(true);
        }
        expect(progressionOf(spans).length).toBeLessThanOrEqual(8);
      }
    }
  });

  it('theory helpers stay in range for all keys and any chroma', () => {
    const r = rng(3);
    for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as const) {
      const k: KeyId = { tonic: t, mode };
      expect(validKey(relativeOf(k))).toBe(true);
      expect(camelotCode(k)).toMatch(/^(1[0-2]|[1-9])[AB]$/);
      const comp = camelotCompatible(k); expect(comp.length).toBe(3);
      for (const c of comp) { expect(validKey(c.key)).toBe(true); expect(c.code).toBe(camelotCode(c.key)); }
      expect(transpositions(k).length).toBe(12);
      expect(suggestByGoal(k).length).toBe(4);
      for (const kind of KINDS) {
        const c = chroma(r, kind);
        for (const f of compatibleScales(t, c, 0.9)) { expect(f.coverage).toBeGreaterThanOrEqual(0); expect(f.coverage).toBeLessThanOrEqual(1 + 1e-9); }
        for (const s of SCALES) for (const o of outOfScaleNotes(t, s, c)) { expect(finite(o.share)).toBe(true); expect(NOTE_NAMES).toContain(o.note); }
      }
    }
  });

  it('classifyMaterial is finite for odd inputs', () => {
    const r = rng(4);
    for (let n = 0; n < 300; n++) {
      const d = [0, 0.1, 1, 30, 600, 1e6][n % 6];
      const res = classifyMaterial({ durationSeconds: d, onsetRate: r() * 20, bpm: n % 3 ? r() * 300 : null, bpmConfidence: r(), tailToHeadEnergy: n % 5 ? r() * 5 : 0 });
      expect(finite(res.confidence)).toBe(true); expect(res.confidence).toBeGreaterThan(0); expect(res.confidence).toBeLessThanOrEqual(1);
      expect(Object.values(res.scores).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    }
    expect(finite(barFit(10, 0).fit)).toBe(true);
  });

  it('explorer works for every key, mood and tempo', () => {
    for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as const) for (const m of MOODS) for (const bpm of [null, 30, 100, 240]) {
      const ex = explore({ tonic: t, mode }, m.id, bpm);
      expect(ex.notes.length).toBeGreaterThan(0);
      expect(ex.progressions.length).toBeGreaterThan(0);
      for (const p of ex.progressions) for (const c of p.chords) { expect(c.name).toMatch(/^[A-G]/); for (const pc of c.pcs) { expect(pc).toBeGreaterThanOrEqual(0); expect(pc).toBeLessThan(12); } }
      expect(relatedKeys({ tonic: t, mode }).compatible.length).toBe(3);
    }
    for (const bpm of [30, 77.7, 240]) { const tb = tempoToolbox(bpm); for (const v of [tb.beatMs, tb.barSeconds, tb.half, tb.double, ...tb.delays.map((d) => d.ms)]) expect(finite(v) && v > 0).toBe(true); }
  });
});
