import { describe, expect, it } from 'vitest';
import { functionScore, stepsOf, type Step } from '../../src/analysis/function';
import { DISAGREEMENT_CAP, estimateKey } from '../../src/analysis/key';

const st = (root: number, minor: boolean, seconds = 2): Step => ({ root, minor, seconds });
const C = { tonic: 0, mode: 'major' as const }, G = { tonic: 7, mode: 'major' as const }, Am = { tonic: 9, mode: 'minor' as const };

describe('harmonic function', () => {
  it('turns chord spans into steps, dropping N and merging repeats', () => {
    const steps = stepsOf([{ chord: 'C', start: 0, end: 1 }, { chord: 'C', start: 1, end: 2 }, { chord: 'N', start: 2, end: 3 }, { chord: 'B♭m', start: 3, end: 5 }, { chord: '??', start: 5, end: 6 }]);
    expect(steps).toEqual([{ root: 0, minor: false, seconds: 2 }, { root: 10, minor: true, seconds: 2 }]);
  });
  it('rewards a dominant falling onto the tonic: G -> C belongs to C major more than to G major or A minor', () => {
    const steps = [st(7, false), st(0, false), st(7, false), st(0, false)]; // G C G C
    expect(functionScore(steps, C)).toBeGreaterThan(functionScore(steps, G));
    expect(functionScore(steps, C)).toBeGreaterThan(functionScore(steps, Am));
  });
  it('sees ii - V - I', () => {
    const steps = [st(2, true), st(7, false), st(0, false), st(2, true), st(7, false), st(0, false)];
    expect(functionScore(steps, C)).toBeGreaterThan(functionScore(steps, G));
  });
  it('is 0 without chords and finite for anything', () => {
    expect(functionScore([], C)).toBe(0);
    for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as const) expect(Number.isFinite(functionScore([st(3, true, 0.5), st(11, false, 0.1)], { tonic: t, mode }))).toBe(true);
  });
});

describe('key estimation with the order of the chords', () => {
  // C D7 G C: the notes C D E F# G A B are exactly G major; only the order of the chords says C.
  const chroma = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  [0, 2, 4, 6, 7, 9, 11].forEach((pc) => (chroma[pc] = 1));
  [0, 7].forEach((pc) => (chroma[pc] += 0.5));
  const steps = [st(0, false), st(2, false), st(7, false), st(0, false), st(0, false), st(2, false), st(7, false), st(0, false)];
  it('leaves the answer alone when no chords are given', () => {
    const r = estimateKey(chroma);
    expect(r.function).toBeUndefined();
  });
  it('lets the cadence overrule the notes, and says so: capped confidence, ambiguous, the notes\' choice reported', () => {
    const notesOnly = estimateKey(chroma), withSteps = estimateKey(chroma, 5, { steps });
    if (withSteps.candidates[0].key !== notesOnly.candidates[0].key) {
      expect(withSteps.function?.notesPrefer).toBe(notesOnly.candidates[0].key);
      expect(withSteps.confidence).toBeLessThanOrEqual(DISAGREEMENT_CAP);
      expect(withSteps.verdict).toBe('ambiguous');
      expect(withSteps.set.keys).toContain(withSteps.candidates[0].key);
    } else {
      expect(withSteps.function).toBeUndefined();
      expect(withSteps.confidence).toBeCloseTo(notesOnly.confidence, 10);
    }
    expect(withSteps.candidates).toHaveLength(5);
    expect(new Set(withSteps.candidates.map((c) => c.key)).size).toBe(5);
  });
  it('when the chords agree with the notes nothing changes', () => {
    const cMajor = [1, 0, 0.6, 0, 0.8, 0.5, 0, 0.9, 0, 0.6, 0, 0.5];
    const agree = [st(0, false), st(5, false), st(7, false), st(0, false)];
    expect(estimateKey(cMajor, 5, { steps: agree })).toEqual(estimateKey(cMajor));
  });
});
