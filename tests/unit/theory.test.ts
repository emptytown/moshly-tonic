import { describe, expect, it } from 'vitest';
import {
  camelotCode, camelotCompatible, compatibleScales, keyName, outOfScaleNotes, parallelOf, relationBetween, relativeOf, scaleById,
  suggestByGoal, transpositions,
} from '../../src/analysis/theory';

const C = { tonic: 0, mode: 'major' as const };
const Am = { tonic: 9, mode: 'minor' as const };

describe('Camelot wheel', () => {
  it('maps well-known keys', () => {
    expect(camelotCode(C)).toBe('8B');
    expect(camelotCode(Am)).toBe('8A');
    expect(camelotCode({ tonic: 7, mode: 'major' })).toBe('9B'); // G
    expect(camelotCode({ tonic: 4, mode: 'minor' })).toBe('9A'); // Em
    expect(camelotCode({ tonic: 5, mode: 'major' })).toBe('7B'); // F
    expect(camelotCode({ tonic: 11, mode: 'major' })).toBe('1B'); // B
    expect(camelotCode({ tonic: 8, mode: 'minor' })).toBe('1A'); // A♭m
  });
  it('lists relative and neighbouring keys', () => {
    const codes = camelotCompatible(Am).map((c) => c.code).sort();
    expect(codes).toEqual(['7A', '8B', '9A']);
    expect(camelotCompatible(C).map((c) => c.code).sort()).toEqual(['7B', '8A', '9B']);
  });
  it('wraps around 12 to 1', () => {
    const codes = camelotCompatible({ tonic: 11, mode: 'major' }).map((c) => c.code).sort(); // 1B
    expect(codes).toEqual(['12B', '1A', '2B']);
  });
});

describe('relations', () => {
  it('finds relative and parallel keys', () => {
    expect(keyName(relativeOf(Am))).toBe('C major');
    expect(keyName(relativeOf(C))).toBe('A minor');
    expect(keyName(parallelOf(C))).toBe('C minor');
    expect(relationBetween(Am, C)).toBe('relative');
    expect(relationBetween(C, parallelOf(C))).toBe('parallel');
    expect(relationBetween(C, { tonic: 7, mode: 'major' })).toBe('fifth');
    expect(relationBetween(C, C)).toBe('same');
  });
});

describe('scales', () => {
  const cMajorChroma = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1];
  it('keeps only scales that cover the detected notes', () => {
    const ids = compatibleScales(0, cMajorChroma).map((s) => s.id);
    expect(ids).toContain('major');
    expect(ids).not.toContain('natural-minor');
  });
  it('reports notes outside the scale only above the threshold', () => {
    const chroma = [...cMajorChroma].map((x) => x * 10);
    chroma[6] = 2; // F♯ ≈ 3 % of the energy
    expect(outOfScaleNotes(0, scaleById('major'), chroma, 0.05)).toEqual([]);
    chroma[6] = 20;
    expect(outOfScaleNotes(0, scaleById('major'), chroma, 0.05).map((n) => n.note)).toEqual(['F♯']);
  });
});

describe('goal suggestions', () => {
  it('gives one suggestion per goal and always marks them as convention', () => {
    const s = suggestByGoal(Am);
    expect(s.map((x) => x.goal)).toEqual(['dark', 'pop', 'modern', 'tense']);
    expect(s.every((x) => x.convention === true && x.why.length > 10)).toBe(true);
    expect(s.find((x) => x.goal === 'dark')!.scale).toBe('A phrygian');
    expect(s.find((x) => x.goal === 'modern')!.scale).toBe('A dorian');
    expect(s.find((x) => x.goal === 'tense')!.scale).toBe('A harmonic minor');
  });
  it('uses different suggestions for major keys', () => {
    const s = suggestByGoal(C);
    expect(s.find((x) => x.goal === 'pop')!.scale).toBe('C major (ionian)');
    expect(s.find((x) => x.goal === 'modern')!.scale).toBe('C lydian');
  });
});

describe('transpositions', () => {
  it('flags the shifts that land next to the original key on the wheel', () => {
    const t = transpositions(Am);
    expect(t.find((x) => x.semitones === -5)!.mixesWithOriginal).toBe(true); // E minor = 9A
    expect(t.find((x) => x.semitones === 5)!.mixesWithOriginal).toBe(true); // D minor = 7A
    expect(t.find((x) => x.semitones === 1)!.mixesWithOriginal).toBe(false);
    expect(t.some((x) => x.semitones === 0)).toBe(false);
  });
});

describe('compatible scales above the chroma noise floor', () => {
  it('ranks mixolydian above major when the flat seventh is heard, even with a floor on every note', async () => {
    const { compatibleScales } = await import('../../src/mcore/core/theory');
    // A mixolydian (A B C# D E F# G) with every other note at a 4 % floor, as a real mix gives
    const c = new Array(12).fill(0.04); [9, 11, 1, 2, 4, 6, 7].forEach((pc) => (c[pc] = 0.15)); c[9] = 0.25;
    const s = compatibleScales(9, c, 0);
    expect(s[0].name).toBe('A mixolydian');
    expect(s[0].coverage).toBeGreaterThan(0.95);
    expect(compatibleScales(9, c).map((x) => x.name)).toContain('A mixolydian');
  });
});
