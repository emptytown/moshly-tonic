import { describe, expect, it } from 'vitest';
import { mirexScore, parseKey } from '../../scripts/eval/score';

describe('eval scoring', () => {
  it('parses common key spellings', () => {
    expect(parseKey('A minor')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('Am')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('F# major')).toEqual({ tonic: 6, mode: 'major' });
    expect(parseKey('Bb')).toEqual({ tonic: 10, mode: 'major' });
    expect(parseKey('C♯ min')).toEqual({ tonic: 1, mode: 'minor' });
    expect(parseKey('nonsense')).toBeNull();
  });
  it('applies the MIREX weights', () => {
    const cMaj = { tonic: 0, mode: 'major' as const };
    expect(mirexScore(cMaj, cMaj)).toBe(1);
    expect(mirexScore(cMaj, { tonic: 7, mode: 'major' })).toBe(0.5);
    expect(mirexScore(cMaj, { tonic: 9, mode: 'minor' })).toBe(0.3);
    expect(mirexScore(cMaj, { tonic: 0, mode: 'minor' })).toBe(0.2);
    expect(mirexScore(cMaj, { tonic: 2, mode: 'minor' })).toBe(0);
  });
});
