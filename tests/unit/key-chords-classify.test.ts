import { describe, expect, it } from 'vitest';
import { estimateChords, estimateChordsInKey, keyVocabulary, progressionOf } from '../../src/analysis/chords';
import { barFit, classifyMaterial } from '../../src/analysis/classify';
import { CLEAR_CONFIDENCE, estimateKey } from '../../src/analysis/key';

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
    expect(r.confidence).toBeLessThan(CLEAR_CONFIDENCE);
    expect(r.margin).toBeLessThan(0.05);
    expect(r.family.confidence).toBeLessThan(0.4); // no information: not even the notes are known
  });
  it('confidence rises with the margin and with window agreement', () => {
    const decisive = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11]));
    const muddy = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11].concat([1, 6, 8, 10]).slice(0, 11)));
    expect(decisive.confidence).toBeGreaterThan(muddy.confidence);
    const w = chroma([0, 2, 4, 5, 7, 9, 11]), other = chroma([2, 4, 6, 7, 9, 11, 1]);
    const agree = estimateKey(w, 5, { windows: [w, w, w, w] });
    const split = estimateKey(w, 5, { windows: [w, other, other, other] });
    expect(agree.agreement).toBe(1);
    expect(split.agreement).toBeCloseTo(0.25, 5);
    expect(agree.confidence).toBeGreaterThan(split.confidence);
  });
  it('never claims more than ~50 % when two keys are nearly tied, even if every window agrees', () => {
    const tone = new Array(12).fill(0); tone[9] = 1; // one pitch class: A
    const r = estimateKey(tone, 5, { windows: [tone, tone, tone, tone] });
    expect(r.agreement).toBe(1);
    expect(r.margin).toBeLessThan(0.05);
    expect(r.confidence).toBeLessThan(CLEAR_CONFIDENCE);
    expect(r.verdict).toBe('ambiguous');
  });
  it('reports the key family (winner + relative) with at least the exact confidence', () => {
    const r = estimateKey(chroma([0, 2, 4, 5, 7, 9, 11]));
    expect(r.family.keys).toHaveLength(2);
    expect(['C major', 'A minor']).toContain(r.family.keys[0]);
    expect(r.family.keys.slice().sort()).toEqual(['A minor', 'C major']);
    expect(r.family.confidence).toBeGreaterThanOrEqual(r.confidence);
  });
  it('a bass-heavy tonic breaks a relative-key tie', () => {
    const notes = chroma([0, 2, 4, 5, 7, 9, 11]); // C major / A minor share these
    const bassOnA = new Array(12).fill(0); bassOnA[9] = 1;
    const bassOnC = new Array(12).fill(0); bassOnC[0] = 1;
    expect(estimateKey(notes, 5, { bass: bassOnA }).candidates[0].key).toBe('A minor');
    expect(estimateKey(notes, 5, { bass: bassOnC }).candidates[0].key).toBe('C major');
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

describe('key-aware chords', () => {
  const frameOf = (pcs: number[], noise = 0) => Float32Array.from({ length: 12 }, (_, i) => (pcs.includes(i) ? 1 : 0) + noise * ((i * 7919) % 13) / 13);
  const D = { tonic: 2, mode: 'major' as const };
  it('knows the vocabulary of a key, including the borrowed bVII', () => {
    const v = keyVocabulary(D);
    expect(v.has('2')).toBe(true);   // D
    expect(v.has('7')).toBe(true);   // G
    expect(v.has('9')).toBe(true);   // A
    expect(v.has('0')).toBe(true);   // C, the bVII
    expect(v.has('4m')).toBe(true);  // Em
    expect(v.has('3')).toBe(false);  // Eb major is not a D-major chord
  });
  it('recovers D - G - A - C in D major, with noise, merging repeated windows', () => {
    const seq = [[2, 6, 9], [7, 11, 2], [9, 1, 4], [0, 4, 7]];
    const frames = seq.flatMap((c) => Array.from({ length: 12 }, () => frameOf(c, 0.4)));
    expect(progressionOf(estimateChordsInKey(frames, 0.1, D))).toEqual(['D', 'G', 'A', 'C']);
  });
  it('does not flip on a single noisy window', () => {
    const d = [2, 6, 9], frames = [...Array.from({ length: 10 }, () => frameOf(d)), ...Array.from({ length: 3 }, () => frameOf([3, 7, 10])), ...Array.from({ length: 10 }, () => frameOf(d))];
    expect(progressionOf(estimateChordsInKey(frames, 0.1, D))).toEqual(['D']);
  });
  it('marks silence as no chord and handles empty input', () => {
    expect(progressionOf(estimateChordsInKey(Array.from({ length: 12 }, () => new Float32Array(12)), 0.1, D))).toEqual([]);
    expect(estimateChordsInKey([], 0.1, D)).toEqual([]);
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

describe('sevenths (opt-in)', () => {
  it('parses Tonic chord symbols with sevenths', async () => {
    const { parseChord } = await import('../../src/mcore/core/chords');
    expect(parseChord('Cmaj7')).toEqual({ root: 0, minor: false, seventh: 'maj7' });
    expect(parseChord('F♯m7')).toEqual({ root: 6, minor: true, seventh: 'm7' });
    expect(parseChord('B♭7')).toEqual({ root: 10, minor: false, seventh: '7' });
    expect(parseChord('E♭m')).toEqual({ root: 3, minor: true, seventh: null });
    expect(parseChord('N')).toBeNull();
    expect(parseChord('H7')).toBeNull();
  });
  it('names the seventh when it sounds with the triad and leaves the triad alone', async () => {
    const { addSevenths } = await import('../../src/mcore/core/chords');
    const frame = (pcs: number[]) => { const v = new Float32Array(12); pcs.forEach((p) => (v[p] = 1)); return v; };
    const frames = [...Array(10)].map(() => frame([7, 11, 2, 5])); // G B D F = G7
    const out = addSevenths([{ chord: 'G', start: 0, end: 1 }], frames, 0.1);
    expect(out[0].chord).toBe('G7');
    const plain = addSevenths([{ chord: 'C', start: 0, end: 1 }], [...Array(10)].map(() => frame([0, 4, 7])), 0.1);
    expect(plain[0].chord).toBe('C');
  });
});

describe('key over time', () => {
  it('finds a modulation from C major to E major, at the right window, and nothing when the key holds', async () => {
    const { keyPath } = await import('../../src/mcore/core/key');
    const prof = (tonic: number) => { const v = new Array(12).fill(0.1); [0, 2, 4, 5, 7, 9, 11].forEach((d) => (v[(tonic + d) % 12] = 1)); v[tonic] = 2; v[(tonic + 7) % 12] = 1.5; return v; };
    const w = [...Array(8)].map(() => prof(0)).concat([...Array(8)].map(() => prof(4)));
    const s = keyPath(w, 5);
    expect(s.map((x) => x.key)).toEqual(['C major', 'E major']);
    expect(s[1].start).toBe(40);
    expect(keyPath([...Array(16)].map(() => prof(0)), 5).map((x) => x.key)).toEqual(['C major']);
  });
  it('does not call a move to the relative key (same notes) a modulation', async () => {
    const { keyPath } = await import('../../src/mcore/core/key');
    const c = (tonic: number) => { const v = new Array(12).fill(0.1); [0, 2, 4, 5, 7, 9, 11].forEach((d) => (v[d] = 1)); v[tonic] = 2.5; return v; };
    expect(keyPath([...Array(8)].map(() => c(0)).concat([...Array(8)].map(() => c(9))), 5)).toHaveLength(1);
  });
  it('merges a passing section shorter than the minimum', async () => {
    const { keyPath } = await import('../../src/mcore/core/key');
    const prof = (tonic: number) => { const v = new Array(12).fill(0.1); [0, 2, 4, 5, 7, 9, 11].forEach((d) => (v[(tonic + d) % 12] = 1)); v[tonic] = 2; return v; };
    const w = [...Array(8)].map(() => prof(0)).concat([prof(6), prof(6)], [...Array(8)].map(() => prof(0)));
    expect(keyPath(w, 5).map((x) => x.key)).toEqual(['C major']);
  });
  it('hears a section standing on the dominant as a preparation of the key that follows (pedal rule)', async () => {
    const { keyPath } = await import('../../src/mcore/core/key');
    const prof = (tonic: number) => { const v = new Array(12).fill(0.1); [0, 2, 4, 5, 7, 9, 11].forEach((d) => (v[(tonic + d) % 12] = 1)); v[tonic] = 2; v[(tonic + 7) % 12] = 1.5; return v; };
    const bassOn = (pc: number) => { const b = new Array(12).fill(0.05); b[pc] = 1; return b; };
    // E major, then 40 s in B major over a B pedal, then E major again: the B section prepares E
    const w = [...Array(8)].map(() => prof(4)).concat([...Array(8)].map(() => prof(11)), [...Array(8)].map(() => prof(4)));
    const pedal = [...Array(8)].map(() => bassOn(4)).concat([...Array(8)].map(() => bassOn(11)), [...Array(8)].map(() => bassOn(4)));
    expect(keyPath(w, 5, pedal, undefined, { regionSeconds: 0 }).map((x) => x.key)).toEqual(['E major']);
    // with a moving bass it is a real modulation to the dominant, kept when the monotonality rule is off
    const moving = w.map((_, i) => bassOn([11, 6, 4, 9][i % 4]));
    expect(keyPath(w, 5, moving, undefined, { regionSeconds: 0 }).map((x) => x.key)).toEqual(['E major', 'B major', 'E major']);
  });
  it('treats a short excursion to a related key, with the home key on both sides, as a region (monotonality)', async () => {
    const { keyPath } = await import('../../src/mcore/core/key');
    const prof = (tonic: number) => { const v = new Array(12).fill(0.1); [0, 2, 4, 5, 7, 9, 11].forEach((d) => (v[(tonic + d) % 12] = 1)); v[tonic] = 2; v[(tonic + 7) % 12] = 1.5; return v; };
    const w = (mid: number, n: number) => [...Array(8)].map(() => prof(0)).concat([...Array(n)].map(() => prof(mid)), [...Array(8)].map(() => prof(0)));
    expect(keyPath(w(5, 8), 5).map((x) => x.key)).toEqual(['C major']); // 40 s in F (IV): a region
    expect(keyPath(w(5, 8), 5, undefined, undefined, { regionSeconds: 0 }).map((x) => x.key)).toEqual(['C major', 'F major', 'C major']);
    expect(keyPath(w(2, 8), 5).map((x) => x.key)).toEqual(['C major', 'D major', 'C major']); // D major is not in C: a modulation
  });
});

describe('leading tone of the minor (gated by the bass)', () => {
  it('lets a raised seventh decide C-sharp minor over E major only when the bass leans to C-sharp', async () => {
    const { rankKeys } = await import('../../src/mcore/core/key');
    const { OWN_KEY_OPTIONS } = await import('../../src/mcore/bridges/tonic/analyse');
    // the seven shared notes of E major / C-sharp minor, both tonics equally loud, plus B-sharp (C) as the leading tone
    const v = new Array(12).fill(0.05); [4, 6, 8, 9, 11, 1, 3].forEach((p) => (v[p] = 1)); v[1] = 1.6; v[4] = 1.6; v[0] = 0.7;
    const bass = (pc: number) => { const b = new Array(12).fill(0.05); b[pc] = 1; return b; };
    const top = (b: number[], lt: number) => rankKeys(v, b, { ...OWN_KEY_OPTIONS, bassWeight: 0, leadingTone: lt })[0].id;
    expect(top(bass(1), 0.16)).toEqual({ tonic: 1, mode: 'minor' });
    const rC = rankKeys(v, bass(4), { ...OWN_KEY_OPTIONS, bassWeight: 0, leadingTone: 0.16 }), r0 = rankKeys(v, bass(4), { ...OWN_KEY_OPTIONS, bassWeight: 0, leadingTone: 0 });
    const cm = (r: typeof rC) => r.find((x) => x.id.tonic === 1 && x.id.mode === 'minor')!.r;
    expect(cm(rC)).toBeCloseTo(cm(r0), 10); // bass on E: no bonus
  });
});
