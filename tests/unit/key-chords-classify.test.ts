import { describe, expect, it } from 'vitest';
import { estimateChords, progressionOf } from '../../src/analysis/chords';
import { barFit, classifyMaterial } from '../../src/analysis/classify';
import { AMBIGUOUS_MARGIN, estimateKey } from '../../src/analysis/key';

const chroma = (pcs: number[]) => { const c = new Array(12).fill(0.02); pcs.forEach((p) => (c[p] = 1)); return c; };

describe('key estimation', () => {
  it('finds C major from a C major scale profile and ranks its relative second', () => {
    const r = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11]));
    expect(r.candidates[0].key).toBe('C major');
    expect(r.candidates.slice(1, 5).some((c) => c.relationToTop === 'relative')).toBe(true);
    expect(r.candidates.length).toBe(5);
  });
  it('finds A minor from an A minor triad profile', () => {
    expect(estimateKey(chroma([9, 0, 4, 9, 9])).candidates[0].tonic).toBe(9);
  });
  it('scores sum to at most 1 and are sorted', () => {
    const r = estimateKey(chroma([0, 4, 7]));
    const s = r.candidates.map((c) => c.score);
    expect(s.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1);
    expect([...s].sort((a, b) => b - a)).toEqual(s);
  });
  it('calls a flat profile ambiguous and never "clear"', () => {
    const r = estimateKey(new Array(12).fill(1));
    expect(r.verdict).toBe('ambiguous');
    expect(r.margin).toBeLessThan(AMBIGUOUS_MARGIN);
  });
  it('reports the margin as the gap between the first two candidates', () => {
    const r = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11]));
    expect(r.margin).toBeCloseTo(r.candidates[0].correlation - r.candidates[1].correlation, 10);
  });
});

describe('chords', () => {
  const frameOf = (pcs: number[]) => Float32Array.from({ length: 12 }, (_, i) => (pcs.includes(i) ? 1 : 0));
  it('recovers C - F - G - Am and merges repeated frames', () => {
    const seq = [[0, 4, 7], [5, 9, 0], [7, 11, 2], [9, 0, 4]];
    const frames = seq.flatMap((c) => Array.from({ length: 10 }, () => frameOf(c)));
    const spans = estimateChords(frames, 0.1, 1);
    expect(progressionOf(spans)).toEqual(['C', 'F', 'G', 'Am']);
    expect(spans.length).toBe(4);
  });
  it('marks silence as no chord', () => {
    const spans = estimateChords(Array.from({ length: 10 }, () => new Float32Array(12)), 0.1, 1);
    expect(progressionOf(spans)).toEqual([]);
  });
});

describe('material classification', () => {
  const base = { onsetRate: 2, bpm: null, bpmConfidence: 0, tailToHeadEnergy: 1 };
  it('calls a short decaying hit a one-shot', () => {
    const r = classifyMaterial({ ...base, durationSeconds: 0.8, onsetRate: 0.5, tailToHeadEnergy: 0.05 });
    expect(r.type).toBe('one-shot');
  });
  it('calls a bar-aligned 4-bar clip a loop', () => {
    const r = classifyMaterial({ ...base, durationSeconds: 8, bpm: 120, bpmConfidence: 0.9 }); // 8 s at 120 BPM = 4 bars
    expect(r.type).toBe('loop');
  });
  it('calls three minutes a song', () => {
    expect(classifyMaterial({ ...base, durationSeconds: 180, bpm: 118, bpmConfidence: 0.8 }).type).toBe('song');
  });
  it('confidence is the share of the winner and scores sum to 1', () => {
    const r = classifyMaterial({ ...base, durationSeconds: 8, bpm: 120, bpmConfidence: 0.9 });
    expect(Object.values(r.scores).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(r.confidence).toBe(r.scores[r.type]);
  });
  it('barFit is 1 for whole bars and 0 far from them', () => {
    expect(barFit(8, 120).fit).toBeCloseTo(1, 5);
    expect(barFit(7.1, 120).fit).toBeLessThan(0.3);
  });
});
