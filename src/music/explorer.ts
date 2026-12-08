/**
 * The Explorer: given a key and a mood, propose a scale, the notes to lean on, chord progressions and a tempo range.
 *
 * Everything here is a stylistic CONVENTION from common practice, not a rule and not a guarantee. Chord names and Roman numerals are
 * computed from semitone offsets, never typed by hand, so they cannot drift apart.
 */
import { NOTE_NAMES, SCALES, camelotCode, camelotCompatible, keyName, parallelOf, relativeOf, scaleById, scalePitchClasses, type KeyId, type Mode } from '@emptytown/mcore/music';

export type Quality = 'maj' | 'min' | 'dim' | 'aug' | 'dom7' | 'maj7' | 'min7' | 'sus4';
export interface ChordSpec { offset: number; quality: Quality }

const SUFFIX: Record<Quality, string> = { maj: '', min: 'm', dim: 'dim', aug: 'aug', dom7: '7', maj7: 'maj7', min7: 'm7', sus4: 'sus4' };
const INTERVALS: Record<Quality, number[]> = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], dom7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], sus4: [0, 5, 7] };
const ROMAN = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
const isMinorish = (q: Quality) => q === 'min' || q === 'dim' || q === 'min7';

export const chordName = (tonic: number, c: ChordSpec) => NOTE_NAMES[(tonic + c.offset) % 12] + SUFFIX[c.quality];
export const chordPitchClasses = (tonic: number, c: ChordSpec) => INTERVALS[c.quality].map((i) => (tonic + c.offset + i) % 12);
/** Roman numeral relative to the tonic: lower case for minor and diminished chords, a degree sign for diminished, "7" for dominant sevenths. */
export function romanNumeral(c: ChordSpec): string {
  const base = ROMAN[c.offset % 12], r = isMinorish(c.quality) ? base.toLowerCase() : base;
  return r + (c.quality === 'dim' ? '°' : c.quality === 'aug' ? '+' : c.quality === 'dom7' ? '7' : c.quality === 'maj7' ? 'maj7' : c.quality === 'min7' ? '7' : c.quality === 'sus4' ? 'sus4' : '');
}

/* ---------- notes of a scale ---------- */

export type NoteRole = 'tonic' | 'stable' | 'colour' | 'neutral';
export interface ScaleNote { name: string; pc: number; degree: string; role: NoteRole }

const DEGREE = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
/** The interval that gives each mode its colour (semitones above the tonic). */
const CHARACTER: Record<string, number[]> = {
  dorian: [9], phrygian: [1], lydian: [6], mixolydian: [10], locrian: [1, 6], 'harmonic-minor': [11], 'melodic-minor': [9, 11], 'phrygian-dominant': [1, 4], blues: [6],
};

export function scaleNotes(tonic: number, scaleId: string): ScaleNote[] {
  const sc = scaleById(scaleId), colour = CHARACTER[scaleId] ?? [];
  return sc.intervals.map((i) => {
    const third = i === 3 || i === 4, fifth = i === 7;
    const role: NoteRole = i === 0 ? 'tonic' : colour.includes(i) ? 'colour' : third || fifth ? 'stable' : 'neutral';
    return { name: NOTE_NAMES[(tonic + i) % 12], pc: (tonic + i) % 12, degree: scaleId === 'locrian' && i === 6 ? '♭5' : DEGREE[i], role };
  });
}

/** Diatonic triads of a 7-note scale, built by stacking thirds, with their Roman numerals. */
export function diatonicChords(tonic: number, scaleId: string): { name: string; numeral: string; chord: ChordSpec }[] {
  const sc = scaleById(scaleId);
  if (sc.intervals.length !== 7) return [];
  return sc.intervals.map((root, d) => {
    const third = (sc.intervals[(d + 2) % 7] - root + 12) % 12, fifth = (sc.intervals[(d + 4) % 7] - root + 12) % 12;
    const quality: Quality = third === 4 && fifth === 7 ? 'maj' : third === 3 && fifth === 7 ? 'min' : third === 3 && fifth === 6 ? 'dim' : third === 4 && fifth === 8 ? 'aug' : 'maj';
    const chord = { offset: root, quality };
    return { name: chordName(tonic, chord), numeral: romanNumeral(chord), chord };
  });
}

/* ---------- moods ---------- */

export type MoodId = 'uplifting' | 'dark' | 'melancholic' | 'dreamy' | 'tense' | 'epic' | 'groovy' | 'calm';
export interface Progression { name: string; why: string; chords: ChordSpec[] }
interface ModeAdvice { scaleId: string; alsoTry: string[]; why: string; progressions: Progression[] }
export interface Mood { id: MoodId; label: string; blurb: string; bpm: { min: number; max: number; note: string }; major: ModeAdvice; minor: ModeAdvice }

const c = (offset: number, quality: Quality): ChordSpec => ({ offset, quality });
const P = (name: string, why: string, ...chords: ChordSpec[]): Progression => ({ name, why, chords });

export const MOODS: Mood[] = [
  { id: 'uplifting', label: 'Uplifting', blurb: 'Open, bright, forward-leaning.', bpm: { min: 110, max: 130, note: 'Pop, house and indie live here.' },
    major: { scaleId: 'major', alsoTry: ['lydian', 'major-pentatonic'], why: 'The plain major scale is the default sound of happy.', progressions: [P('The pop four', 'Tonic, dominant, relative minor, subdominant: the most used loop in pop.', c(0, 'maj'), c(7, 'maj'), c(9, 'min'), c(5, 'maj')), P('Rise and land', 'Starts from the relative minor and resolves up to the tonic.', c(9, 'min'), c(5, 'maj'), c(0, 'maj'), c(7, 'maj')), P('Plain cadence', 'The oldest resolution there is.', c(0, 'maj'), c(5, 'maj'), c(7, 'maj'), c(0, 'maj'))] },
    minor: { scaleId: 'dorian', alsoTry: ['natural-minor', 'minor-pentatonic'], why: 'Dorian keeps the minor colour but its major 6th lifts it.', progressions: [P('Dorian lift', 'The major IV is the dorian signature.', c(0, 'min'), c(5, 'maj'), c(0, 'min'), c(5, 'maj')), P('Minor to major shine', 'Borrowing the bVII brightens a minor tonic.', c(0, 'min'), c(10, 'maj'), c(5, 'maj'), c(0, 'min'))] } },
  { id: 'dark', label: 'Dark', blurb: 'Heavy, shadowed, a little menacing.', bpm: { min: 60, max: 100, note: 'Slow and heavy, or half-time over a fast pulse.' },
    major: { scaleId: 'natural-minor', alsoTry: ['phrygian'], why: 'Borrowing the parallel minor darkens a major tonic.', progressions: [P('Borrowed shade', 'bVI and bVII come from the parallel minor.', c(0, 'maj'), c(8, 'maj'), c(10, 'maj'), c(0, 'maj')), P('Shadow subdominant', 'A minor IV under a major tonic is a classic cloud.', c(0, 'maj'), c(5, 'min'), c(0, 'maj'))] },
    minor: { scaleId: 'phrygian', alsoTry: ['natural-minor', 'locrian'], why: 'The flat 2nd sits a semitone over the tonic and adds weight.', progressions: [P('Phrygian pull', 'The bII chord leans on the tonic.', c(0, 'min'), c(1, 'maj'), c(0, 'min'), c(10, 'maj')), P('Descending weight', 'bVI, bVII and back: slow and heavy.', c(0, 'min'), c(8, 'maj'), c(10, 'maj'), c(0, 'min')), P('Minor plagal', 'iv under i keeps it dark.', c(0, 'min'), c(5, 'min'), c(10, 'maj'), c(8, 'maj'))] } },
  { id: 'melancholic', label: 'Melancholic', blurb: 'Wistful, nostalgic, a smile with tears.', bpm: { min: 60, max: 90, note: 'Ballad territory.' },
    major: { scaleId: 'major', alsoTry: ['natural-minor'], why: 'Major with a borrowed minor IV is the sound of bittersweet.', progressions: [P('Bittersweet', 'The minor iv at the end turns the mood.', c(0, 'maj'), c(7, 'maj'), c(9, 'min'), c(5, 'min')), P('Relative minor home', 'Resting on vi instead of I.', c(9, 'min'), c(5, 'maj'), c(0, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'natural-minor', alsoTry: ['dorian', 'melodic-minor'], why: 'Natural minor is the reference sound of sad.', progressions: [P('The minor four', 'i, bVI, bIII, bVII: a long exhale.', c(0, 'min'), c(8, 'maj'), c(3, 'maj'), c(10, 'maj')), P('Dominant ache', 'A major V makes the return to i hurt.', c(0, 'min'), c(8, 'maj'), c(5, 'min'), c(7, 'maj')), P('Andalusian', 'Descending tetrachord, centuries old.', c(0, 'min'), c(10, 'maj'), c(8, 'maj'), c(7, 'maj'))] } },
  { id: 'dreamy', label: 'Dreamy', blurb: 'Floating, hazy, suspended.', bpm: { min: 70, max: 110, note: 'Relaxed and wide.' },
    major: { scaleId: 'lydian', alsoTry: ['major-pentatonic', 'major'], why: 'The raised 4th gives a bright, floating colour.', progressions: [P('Lydian float', 'The II chord carries the sharp 4th.', c(0, 'maj7'), c(2, 'maj'), c(0, 'maj7'), c(7, 'maj')), P('Soft sevenths', 'Maj7 and m7 chords blur the edges.', c(0, 'maj7'), c(9, 'min7'), c(5, 'maj7'), c(7, 'maj'))] },
    minor: { scaleId: 'dorian', alsoTry: ['minor-pentatonic'], why: 'Dorian is minor without the gloom.', progressions: [P('Dorian haze', 'Seventh chords and the major IV.', c(0, 'min7'), c(5, 'dom7'), c(0, 'min7'), c(10, 'maj7')), P('Slow drift', 'Two chords, plenty of air.', c(0, 'min7'), c(5, 'maj7'))] } },
  { id: 'tense', label: 'Tense', blurb: 'Unsettled, pulling forward, unresolved.', bpm: { min: 100, max: 140, note: 'Driving or ticking.' },
    major: { scaleId: 'phrygian-dominant', alsoTry: ['harmonic-minor'], why: 'A flat 2nd over a major tonic chord is unstable and dramatic.', progressions: [P('Descending tension', 'Flat chords walking down to the dominant.', c(0, 'maj'), c(10, 'maj'), c(8, 'maj'), c(7, 'dom7')), P('Dark turn', 'A minor iv and bVI strain a major tonic.', c(0, 'maj'), c(5, 'min'), c(8, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'harmonic-minor', alsoTry: ['phrygian-dominant', 'locrian'], why: 'The raised 7th pulls hard towards the tonic.', progressions: [P('Classical pull', 'Minor i, diminished ii and a dominant seventh.', c(0, 'min'), c(2, 'dim'), c(7, 'dom7'), c(0, 'min')), P('Unanswered', 'Ends on the dominant and never resolves.', c(0, 'min'), c(5, 'min'), c(7, 'maj')), P('Minor with a major V', 'The raised 7th of the dominant is the tension.', c(0, 'min'), c(8, 'maj'), c(7, 'maj'), c(0, 'min'))] } },
  { id: 'epic', label: 'Epic', blurb: 'Big, cinematic, heroic.', bpm: { min: 70, max: 110, note: 'Broad and slow, or 120-150 with heavy percussion.' },
    major: { scaleId: 'mixolydian', alsoTry: ['major', 'lydian'], why: 'The flat 7th gives a rock, anthemic edge.', progressions: [P('Anthem', 'bVII and IV around the tonic.', c(0, 'maj'), c(10, 'maj'), c(5, 'maj'), c(0, 'maj')), P('Heroic climb', 'V and bVII lead the lift.', c(0, 'maj'), c(7, 'maj'), c(10, 'maj'), c(5, 'maj'))] },
    minor: { scaleId: 'natural-minor', alsoTry: ['harmonic-minor', 'dorian'], why: 'Natural minor with bVI and bVII is the sound of film trailers.', progressions: [P('Trailer', 'bVI, bVII, back to i: wide and heavy.', c(0, 'min'), c(8, 'maj'), c(10, 'maj'), c(0, 'min')), P('Rising', 'bIII and bVII before the bVI.', c(0, 'min'), c(3, 'maj'), c(10, 'maj'), c(8, 'maj'))] } },
  { id: 'groovy', label: 'Groovy', blurb: 'Rhythmic, loose, funky.', bpm: { min: 90, max: 120, note: 'Funk, neo-soul and disco pocket.' },
    major: { scaleId: 'mixolydian', alsoTry: ['major-pentatonic', 'blues'], why: 'Dominant sevenths on I and IV are the funk home.', progressions: [P('Dominant vamp', 'I7 and IV7: pure groove.', c(0, 'dom7'), c(5, 'dom7')), P('Mixolydian walk', 'bVII gives the lift.', c(0, 'dom7'), c(10, 'maj'), c(5, 'maj'), c(0, 'dom7'))] },
    minor: { scaleId: 'dorian', alsoTry: ['minor-pentatonic', 'blues'], why: 'Dorian and the minor pentatonic are the grammar of groove.', progressions: [P('Minor vamp', 'i7 and IV7: the classic two-chord groove.', c(0, 'min7'), c(5, 'dom7')), P('Funk walk', 'bVII7 under the minor tonic.', c(0, 'min7'), c(10, 'dom7'), c(0, 'min7'), c(5, 'dom7'))] } },
  { id: 'calm', label: 'Calm', blurb: 'Soft, spacious, nothing to prove.', bpm: { min: 60, max: 90, note: 'Slow and unhurried.' },
    major: { scaleId: 'major-pentatonic', alsoTry: ['major', 'lydian'], why: 'Five notes, no tension: very hard to play a wrong one.', progressions: [P('Two gentle chords', 'Major sevenths on I and IV.', c(0, 'maj7'), c(5, 'maj7')), P('Slow walk', 'I, iii, IV, V without a hard resolution.', c(0, 'maj'), c(4, 'min'), c(5, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'minor-pentatonic', alsoTry: ['natural-minor', 'dorian'], why: 'The minor pentatonic is calm without the sadness of the 6th and 2nd.', progressions: [P('Quiet minor', 'i7 and iv7: soft and wide.', c(0, 'min7'), c(5, 'min7')), P('Falling gently', 'bVII and bVI under the tonic.', c(0, 'min'), c(10, 'maj'), c(8, 'maj'))] } },
];

export interface Exploration {
  mood: Mood; scaleId: string; scaleLabel: string; why: string; alsoTry: { id: string; label: string }[];
  notes: ScaleNote[]; chords: { name: string; numeral: string; pcs: number[] }[];
  progressions: { name: string; why: string; numerals: string; chords: { name: string; pcs: number[] }[] }[];
  bpm: { min: number; max: number; note: string; detected: number | null; verdict: string | null };
}

const scaleLabel = (tonic: number, id: string) => `${NOTE_NAMES[tonic]} ${scaleById(id).name}`;

export function explore(key: KeyId, moodId: MoodId, detectedBpm: number | null = null): Exploration {
  const mood = MOODS.find((m) => m.id === moodId)!;
  const advice = key.mode === 'major' ? mood.major : mood.minor;
  let verdict: string | null = null;
  if (detectedBpm) {
    const inRange = (b: number) => b >= mood.bpm.min && b <= mood.bpm.max;
    if (inRange(detectedBpm)) verdict = `${detectedBpm.toFixed(0)} BPM is inside the usual range for this mood.`;
    else if (inRange(detectedBpm / 2)) verdict = `At ${detectedBpm.toFixed(0)} BPM, half time (${(detectedBpm / 2).toFixed(0)}) fits this mood.`;
    else if (inRange(detectedBpm * 2)) verdict = `At ${detectedBpm.toFixed(0)} BPM, double time (${(detectedBpm * 2).toFixed(0)}) fits this mood.`;
    else verdict = `${detectedBpm.toFixed(0)} BPM is outside the usual ${mood.bpm.min}-${mood.bpm.max} for this mood; that can still work.`;
  }
  return {
    mood, scaleId: advice.scaleId, scaleLabel: scaleLabel(key.tonic, advice.scaleId), why: advice.why,
    alsoTry: advice.alsoTry.map((id) => ({ id, label: scaleLabel(key.tonic, id) })),
    notes: scaleNotes(key.tonic, advice.scaleId),
    chords: diatonicChords(key.tonic, advice.scaleId).map(({ name, numeral, chord }) => ({ name, numeral, pcs: chordPitchClasses(key.tonic, chord) })),
    progressions: advice.progressions.map((p) => ({ name: p.name, why: p.why, numerals: p.chords.map(romanNumeral).join(' - '), chords: p.chords.map((x) => ({ name: chordName(key.tonic, x), pcs: chordPitchClasses(key.tonic, x) })) })),
    bpm: { ...mood.bpm, detected: detectedBpm, verdict },
  };
}

/* ---------- extras for producers ---------- */

export function tempoToolbox(bpm: number) {
  const beat = 60 / bpm;
  const ms = (beats: number) => Math.round(beat * beats * 1000);
  return {
    beatMs: ms(1), barSeconds: beat * 4,
    loops: [1, 2, 4, 8].map((bars) => ({ bars, seconds: beat * 4 * bars })),
    delays: [{ label: '1/4', ms: ms(1) }, { label: '1/8', ms: ms(0.5) }, { label: '1/8 dotted', ms: ms(0.75) }, { label: '1/8 triplet', ms: ms(1 / 3) }, { label: '1/16', ms: ms(0.25) }],
    half: bpm / 2, double: bpm * 2,
  };
}

export function relatedKeys(key: KeyId) {
  return {
    camelot: camelotCode(key),
    relative: keyName(relativeOf(key)), parallel: keyName(parallelOf(key)),
    compatible: camelotCompatible(key).map((k) => ({ code: k.code, name: keyName(k.key), why: k.why })),
  };
}

export const allScaleIds = SCALES.map((s) => s.id);
export const scaleSet = (tonic: number, id: string) => new Set(scalePitchClasses(tonic, scaleById(id)));
export type { Mode };
