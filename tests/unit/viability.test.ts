import { describe, expect, it } from 'vitest';
import { selectionViability, viabilityOf, VIABILITY_MIN_SECONDS } from '../../src/mcore/bridges/tonic/viability';
import type { ChromaFeatures } from '../../src/mcore/core/types';

/** Frames of a C major texture (C E G strong, the rest of the scale weaker), 10 per second. */
function cMajor(seconds: number): ChromaFeatures {
  const n = seconds * 10, frame = () => { const v = new Float32Array(12).fill(0.02); [0, 4, 7].forEach((p) => (v[p] = 1)); [2, 5, 9, 11].forEach((p) => (v[p] = 0.35)); return v; };
  const bass = () => { const v = new Float32Array(12).fill(0.01); v[0] = 1; v[7] = 0.4; return v; };
  return { frameSeconds: 0.1, energy: Array.from({ length: n }, () => 1), chroma: Array.from({ length: n }, frame), bass: Array.from({ length: n }, bass), tuningCents: 0, centroidHz: 1000 };
}

describe('viability (chance the key of a selection comes out right)', () => {
  it('grows with the key confidence and with the selection length', () => {
    expect(viabilityOf(0.9, 20)).toBeGreaterThan(viabilityOf(0.5, 20));
    expect(viabilityOf(0.7, 40)).toBeGreaterThan(viabilityOf(0.7, 10));
    expect(viabilityOf(0.7, 5)).toBeLessThan(viabilityOf(0.7, 20));
    for (const v of [viabilityOf(0, 1), viabilityOf(1, 60)]) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
  });
  it('answers any selection from the frames of the whole file, and nothing for too short or silent ones', () => {
    const f = cMajor(60);
    const long = selectionViability(f, 5, 45)!, short = selectionViability(f, 5, 9)!;
    expect(long.key).toBe('C major');
    expect(long.viability).toBeGreaterThan(short.viability);
    expect(selectionViability(f, 10, 10 + VIABILITY_MIN_SECONDS / 2)).toBeNull();
    const silent = { ...f, energy: f.energy.map(() => 0) };
    expect(selectionViability(silent, 5, 45)).toBeNull();
  });
});
