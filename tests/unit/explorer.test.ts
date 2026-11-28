import { describe, expect, it } from 'vitest';
import { SCALES } from '../../src/analysis/theory';
import { MOODS, chordName, chordPitchClasses, diatonicChords, explore, relatedKeys, romanNumeral, scaleNotes, tempoToolbox } from '../../src/music/explorer';

const A = 9, C = 0, D = 2;

describe('chord names and numerals are computed', () => {
  it('names chords from the tonic and quality', () => {
    expect(chordName(C, { offset: 7, quality: 'dom7' })).toBe('G7'); expect(chordName(A, { offset: 3, quality: 'maj' })).toBe('C');
    expect(chordName(D, { offset: 5, quality: 'min7' })).toBe('Gm7'); expect(chordName(C, { offset: 6, quality: 'dim' })).toBe('F♯dim');
  });
  it('writes Roman numerals: case for minor, flats for borrowed chords', () => {
    expect(romanNumeral({ offset: 0, quality: 'maj' })).toBe('I'); expect(romanNumeral({ offset: 9, quality: 'min' })).toBe('vi');
    expect(romanNumeral({ offset: 8, quality: 'maj' })).toBe('♭VI'); expect(romanNumeral({ offset: 10, quality: 'maj' })).toBe('♭VII');
    expect(romanNumeral({ offset: 7, quality: 'dom7' })).toBe('V7'); expect(romanNumeral({ offset: 2, quality: 'dim' })).toBe('ii°'); expect(romanNumeral({ offset: 0, quality: 'min7' })).toBe('i7');
  });
  it('gives the pitch classes of a chord', () => { expect(chordPitchClasses(C, { offset: 7, quality: 'dom7' }).sort((a, b) => a - b)).toEqual([2, 5, 7, 11]); });
});

describe('scales', () => {
  it('lists the notes of A minor with degrees and roles', () => {
    const n = scaleNotes(A, 'natural-minor');
    expect(n.map((x) => x.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(n.map((x) => x.degree)).toEqual(['1', '2', '♭3', '4', '5', '♭6', '♭7']);
    expect(n[0].role).toBe('tonic'); expect(n[2].role).toBe('stable'); expect(n[4].role).toBe('stable');
  });
  it('marks the characteristic note of a mode as colour', () => {
    expect(scaleNotes(D, 'dorian').find((x) => x.role === 'colour')!.name).toBe('B'); // the major 6th of D dorian
    expect(scaleNotes(C, 'lydian').find((x) => x.role === 'colour')!.name).toBe('F♯');
    expect(scaleNotes(A, 'phrygian').find((x) => x.role === 'colour')!.name).toBe('B♭');
  });
  it('diatonic chords of C major and A natural minor', () => {
    expect(diatonicChords(C, 'major').map((x) => `${x.numeral}:${x.name}`)).toEqual(['I:C', 'ii:Dm', 'iii:Em', 'IV:F', 'V:G', 'vi:Am', 'vii°:Bdim']);
    expect(diatonicChords(A, 'natural-minor').map((x) => x.name)).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
    expect(diatonicChords(C, 'major-pentatonic')).toEqual([]);
  });
});

describe('explorer', () => {
  it('has a scale that exists, 2+ progressions and a sane tempo range for every mood and mode', () => {
    const ids = new Set(SCALES.map((s) => s.id));
    for (const m of MOODS) {
      expect(m.bpm.min).toBeLessThan(m.bpm.max);
      for (const adv of [m.major, m.minor]) {
        expect(ids.has(adv.scaleId)).toBe(true); adv.alsoTry.forEach((id) => expect(ids.has(id)).toBe(true));
        expect(adv.progressions.length).toBeGreaterThanOrEqual(2);
        for (const p of adv.progressions) { expect(p.chords.length).toBeGreaterThanOrEqual(2); expect(p.why.length).toBeGreaterThan(10); }
      }
    }
  });
  it('proposes dark A minor as A phrygian with chords built on A', () => {
    const e = explore({ tonic: A, mode: 'minor' }, 'dark');
    expect(e.scaleLabel).toBe('A phrygian'); expect(e.notes[1].name).toBe('B♭');
    expect(e.progressions[0].chords[0].name).toBe('Am'); expect(e.progressions[0].numerals.startsWith('i - ')).toBe(true);
  });
  it('the pop four in C is C - G - Am - F with numerals I - V - vi - IV', () => {
    const p = explore({ tonic: C, mode: 'major' }, 'uplifting').progressions[0];
    expect(p.chords.map((x) => x.name)).toEqual(['C', 'G', 'Am', 'F']); expect(p.numerals).toBe('I - V - vi - IV');
  });
  it('transposes: the same mood in D major gives D - A - Bm - G', () => {
    expect(explore({ tonic: D, mode: 'major' }, 'uplifting').progressions[0].chords.map((x) => x.name)).toEqual(['D', 'A', 'Bm', 'G']);
  });
  it('compares the detected BPM with the mood and suggests half or double time', () => {
    expect(explore({ tonic: C, mode: 'major' }, 'uplifting', 123).bpm.verdict).toMatch(/inside/);
    expect(explore({ tonic: A, mode: 'minor' }, 'melancholic', 151).bpm.verdict).toMatch(/half time \(76\)/);
    expect(explore({ tonic: A, mode: 'minor' }, 'calm', 40).bpm.verdict).toMatch(/double time/);
    expect(explore({ tonic: A, mode: 'minor' }, 'calm').bpm.verdict).toBeNull();
  });
});

describe('producer extras', () => {
  it('tempo toolbox at 120 BPM', () => {
    const t = tempoToolbox(120);
    expect(t.beatMs).toBe(500); expect(t.barSeconds).toBe(2); expect(t.loops[2]).toEqual({ bars: 4, seconds: 8 });
    expect(t.delays.find((d) => d.label === '1/8')!.ms).toBe(250); expect(t.delays.find((d) => d.label === '1/8 dotted')!.ms).toBe(375); expect(t.delays.find((d) => d.label === '1/8 triplet')!.ms).toBe(167);
    expect(t.half).toBe(60); expect(t.double).toBe(240);
  });
  it('related keys of A minor', () => {
    const r = relatedKeys({ tonic: A, mode: 'minor' });
    expect(r.camelot).toBe('8A'); expect(r.relative).toBe('C major'); expect(r.parallel).toBe('A major');
    expect(r.compatible.map((x) => x.code).sort()).toEqual(['7A', '8B', '9A']);
  });
});
