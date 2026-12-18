import { describe, expect, it } from 'vitest';
import type { AnalysisResult } from '@emptytown/mcore/music';
import { camelotCode } from '@emptytown/mcore/music';
import { shownKey } from '../../src/ui/Results';

const r = { key: { candidates: [
  { key: 'D major', tonic: 2, mode: 'major', correlation: 0.8, score: 0.3, relationToTop: 'same' },
  { key: 'B minor', tonic: 11, mode: 'minor', correlation: 0.78, score: 0.25, relationToTop: 'relative' },
  { key: 'A minor', tonic: 9, mode: 'minor', correlation: 0.7, score: 0.1, relationToTop: 'other' },
] } } as unknown as AnalysisResult;

describe('shownKey', () => {
  it('is the detected key when nothing is picked, or the detected key is picked', () => {
    expect(shownKey(r)).toMatchObject({ key: 'D major', tonic: 2, picked: false });
    expect(shownKey(r, 'D major').picked).toBe(false);
  });
  it('is the picked suggestion, with its tonic and mode', () => {
    const k = shownKey(r, 'A minor');
    expect(k).toMatchObject({ key: 'A minor', tonic: 9, mode: 'minor', picked: true });
    expect(camelotCode(k)).toBe('8A');
  });
  it('parses a key that is not among the candidates', () => {
    expect(shownKey(r, 'G major')).toMatchObject({ key: 'G major', tonic: 7, mode: 'major', picked: true });
  });
});
