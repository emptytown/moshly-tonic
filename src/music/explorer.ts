/**
 * The Explorer: given a key and a mood, propose a scale, the notes to lean on, chord progressions and a tempo range.
 *
 * Everything here is a stylistic CONVENTION from common practice, not a rule and not a guarantee. Chord names and Roman numerals are
 * computed from semitone offsets, never typed by hand, so they cannot drift apart.
 */
import { NOTE_NAMES, camelotCode, camelotCompatible, keyName, parallelOf, relativeOf, scaleById, scalePitchClasses, type KeyId, type Mode } from '@emptytown/mcore/music';
import { engineText } from '../lib/engineText';
import { t } from '../lib/lang';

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
  { id: 'uplifting', label: t('Uplifting'), blurb: t('Open, bright, forward-leaning.'), bpm: { min: 110, max: 130, note: t('Pop, house and indie live here.') },
    major: { scaleId: 'major', alsoTry: ['lydian', 'major-pentatonic'], why: t('The plain major scale is the default sound of happy.'), progressions: [P(t('The pop four'), t('Tonic, dominant, relative minor, subdominant: the most used loop in pop.'), c(0, 'maj'), c(7, 'maj'), c(9, 'min'), c(5, 'maj')), P(t('Rise and land'), t('Starts from the relative minor and resolves up to the tonic.'), c(9, 'min'), c(5, 'maj'), c(0, 'maj'), c(7, 'maj')), P(t('Plain cadence'), t('The oldest resolution there is.'), c(0, 'maj'), c(5, 'maj'), c(7, 'maj'), c(0, 'maj'))] },
    minor: { scaleId: 'dorian', alsoTry: ['natural-minor', 'minor-pentatonic'], why: t('Dorian keeps the minor colour but its major 6th lifts it.'), progressions: [P(t('Dorian lift'), t('The major IV is the dorian signature.'), c(0, 'min'), c(5, 'maj'), c(0, 'min'), c(5, 'maj')), P(t('Minor to major shine'), t('Borrowing the bVII brightens a minor tonic.'), c(0, 'min'), c(10, 'maj'), c(5, 'maj'), c(0, 'min'))] } },
  { id: 'dark', label: t('Dark'), blurb: t('Heavy, shadowed, a little menacing.'), bpm: { min: 60, max: 100, note: t('Slow and heavy, or half-time over a fast pulse.') },
    major: { scaleId: 'natural-minor', alsoTry: ['phrygian'], why: t('Borrowing the parallel minor darkens a major tonic.'), progressions: [P(t('Borrowed shade'), t('bVI and bVII come from the parallel minor.'), c(0, 'maj'), c(8, 'maj'), c(10, 'maj'), c(0, 'maj')), P(t('Shadow subdominant'), t('A minor IV under a major tonic is a classic cloud.'), c(0, 'maj'), c(5, 'min'), c(0, 'maj'))] },
    minor: { scaleId: 'phrygian', alsoTry: ['natural-minor', 'locrian'], why: t('The flat 2nd sits a semitone over the tonic and adds weight.'), progressions: [P(t('Phrygian pull'), t('The bII chord leans on the tonic.'), c(0, 'min'), c(1, 'maj'), c(0, 'min'), c(10, 'maj')), P(t('Descending weight'), t('bVI, bVII and back: slow and heavy.'), c(0, 'min'), c(8, 'maj'), c(10, 'maj'), c(0, 'min')), P(t('Minor plagal'), t('iv under i keeps it dark.'), c(0, 'min'), c(5, 'min'), c(10, 'maj'), c(8, 'maj'))] } },
  { id: 'melancholic', label: t('Melancholic'), blurb: t('Wistful, nostalgic, a smile with tears.'), bpm: { min: 60, max: 90, note: t('Ballad territory.') },
    major: { scaleId: 'major', alsoTry: ['natural-minor'], why: t('Major with a borrowed minor IV is the sound of bittersweet.'), progressions: [P(t('Bittersweet'), t('The minor iv at the end turns the mood.'), c(0, 'maj'), c(7, 'maj'), c(9, 'min'), c(5, 'min')), P(t('Relative minor home'), t('Resting on vi instead of I.'), c(9, 'min'), c(5, 'maj'), c(0, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'natural-minor', alsoTry: ['dorian', 'melodic-minor'], why: t('Natural minor is the reference sound of sad.'), progressions: [P(t('The minor four'), t('i, bVI, bIII, bVII: a long exhale.'), c(0, 'min'), c(8, 'maj'), c(3, 'maj'), c(10, 'maj')), P(t('Dominant ache'), t('A major V makes the return to i hurt.'), c(0, 'min'), c(8, 'maj'), c(5, 'min'), c(7, 'maj')), P(t('Andalusian'), t('Descending tetrachord, centuries old.'), c(0, 'min'), c(10, 'maj'), c(8, 'maj'), c(7, 'maj'))] } },
  { id: 'dreamy', label: t('Dreamy'), blurb: t('Floating, hazy, suspended.'), bpm: { min: 70, max: 110, note: t('Relaxed and wide.') },
    major: { scaleId: 'lydian', alsoTry: ['major-pentatonic', 'major'], why: t('The raised 4th gives a bright, floating colour.'), progressions: [P(t('Lydian float'), t('The II chord carries the sharp 4th.'), c(0, 'maj7'), c(2, 'maj'), c(0, 'maj7'), c(7, 'maj')), P(t('Soft sevenths'), t('Maj7 and m7 chords blur the edges.'), c(0, 'maj7'), c(9, 'min7'), c(5, 'maj7'), c(7, 'maj'))] },
    minor: { scaleId: 'dorian', alsoTry: ['minor-pentatonic'], why: t('Dorian is minor without the gloom.'), progressions: [P(t('Dorian haze'), t('Seventh chords and the major IV.'), c(0, 'min7'), c(5, 'dom7'), c(0, 'min7'), c(10, 'maj7')), P(t('Slow drift'), t('Two chords, plenty of air.'), c(0, 'min7'), c(5, 'maj7'))] } },
  { id: 'tense', label: t('Tense'), blurb: t('Unsettled, pulling forward, unresolved.'), bpm: { min: 100, max: 140, note: t('Driving or ticking.') },
    major: { scaleId: 'phrygian-dominant', alsoTry: ['harmonic-minor'], why: t('A flat 2nd over a major tonic chord is unstable and dramatic.'), progressions: [P(t('Descending tension'), t('Flat chords walking down to the dominant.'), c(0, 'maj'), c(10, 'maj'), c(8, 'maj'), c(7, 'dom7')), P(t('Dark turn'), t('A minor iv and bVI strain a major tonic.'), c(0, 'maj'), c(5, 'min'), c(8, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'harmonic-minor', alsoTry: ['phrygian-dominant', 'locrian'], why: t('The raised 7th pulls hard towards the tonic.'), progressions: [P(t('Classical pull'), t('Minor i, diminished ii and a dominant seventh.'), c(0, 'min'), c(2, 'dim'), c(7, 'dom7'), c(0, 'min')), P(t('Unanswered'), t('Ends on the dominant and never resolves.'), c(0, 'min'), c(5, 'min'), c(7, 'maj')), P(t('Minor with a major V'), t('The raised 7th of the dominant is the tension.'), c(0, 'min'), c(8, 'maj'), c(7, 'maj'), c(0, 'min'))] } },
  { id: 'epic', label: t('Epic'), blurb: t('Big, cinematic, heroic.'), bpm: { min: 70, max: 110, note: t('Broad and slow, or 120-150 with heavy percussion.') },
    major: { scaleId: 'mixolydian', alsoTry: ['major', 'lydian'], why: t('The flat 7th gives a rock, anthemic edge.'), progressions: [P(t('Anthem'), t('bVII and IV around the tonic.'), c(0, 'maj'), c(10, 'maj'), c(5, 'maj'), c(0, 'maj')), P(t('Heroic climb'), t('V and bVII lead the lift.'), c(0, 'maj'), c(7, 'maj'), c(10, 'maj'), c(5, 'maj'))] },
    minor: { scaleId: 'natural-minor', alsoTry: ['harmonic-minor', 'dorian'], why: t('Natural minor with bVI and bVII is the sound of film trailers.'), progressions: [P(t('Trailer'), t('bVI, bVII, back to i: wide and heavy.'), c(0, 'min'), c(8, 'maj'), c(10, 'maj'), c(0, 'min')), P(t('Rising'), t('bIII and bVII before the bVI.'), c(0, 'min'), c(3, 'maj'), c(10, 'maj'), c(8, 'maj'))] } },
  { id: 'groovy', label: t('Groovy'), blurb: t('Rhythmic, loose, funky.'), bpm: { min: 90, max: 120, note: t('Funk, neo-soul and disco pocket.') },
    major: { scaleId: 'mixolydian', alsoTry: ['major-pentatonic', 'blues'], why: t('Dominant sevenths on I and IV are the funk home.'), progressions: [P(t('Dominant vamp'), t('I7 and IV7: pure groove.'), c(0, 'dom7'), c(5, 'dom7')), P(t('Mixolydian walk'), t('bVII gives the lift.'), c(0, 'dom7'), c(10, 'maj'), c(5, 'maj'), c(0, 'dom7'))] },
    minor: { scaleId: 'dorian', alsoTry: ['minor-pentatonic', 'blues'], why: t('Dorian and the minor pentatonic are the grammar of groove.'), progressions: [P(t('Minor vamp'), t('i7 and IV7: the classic two-chord groove.'), c(0, 'min7'), c(5, 'dom7')), P(t('Funk walk'), t('bVII7 under the minor tonic.'), c(0, 'min7'), c(10, 'dom7'), c(0, 'min7'), c(5, 'dom7'))] } },
  { id: 'calm', label: t('Calm'), blurb: t('Soft, spacious, nothing to prove.'), bpm: { min: 60, max: 90, note: t('Slow and unhurried.') },
    major: { scaleId: 'major-pentatonic', alsoTry: ['major', 'lydian'], why: t('Five notes, no tension: very hard to play a wrong one.'), progressions: [P(t('Two gentle chords'), t('Major sevenths on I and IV.'), c(0, 'maj7'), c(5, 'maj7')), P(t('Slow walk'), t('I, iii, IV, V without a hard resolution.'), c(0, 'maj'), c(4, 'min'), c(5, 'maj'), c(7, 'maj'))] },
    minor: { scaleId: 'minor-pentatonic', alsoTry: ['natural-minor', 'dorian'], why: t('The minor pentatonic is calm without the sadness of the 6th and 2nd.'), progressions: [P(t('Quiet minor'), t('i7 and iv7: soft and wide.'), c(0, 'min7'), c(5, 'min7')), P(t('Falling gently'), t('bVII and bVI under the tonic.'), c(0, 'min'), c(10, 'maj'), c(8, 'maj'))] } },
];

export interface Exploration {
  mood: Mood; scaleId: string; scaleLabel: string; why: string; alsoTry: { id: string; label: string }[];
  notes: ScaleNote[]; chords: { name: string; numeral: string; pcs: number[] }[];
  progressions: { name: string; why: string; numerals: string; chords: { name: string; pcs: number[] }[] }[];
  bpm: { min: number; max: number; note: string; detected: number | null; verdict: string | null };
}

const scaleLabel = (tonic: number, id: string) => engineText(`${NOTE_NAMES[tonic]} ${scaleById(id).name}`);

export function explore(key: KeyId, moodId: MoodId, detectedBpm: number | null = null): Exploration {
  const mood = MOODS.find((m) => m.id === moodId)!;
  const advice = key.mode === 'major' ? mood.major : mood.minor;
  let verdict: string | null = null;
  if (detectedBpm) {
    const inRange = (b: number) => b >= mood.bpm.min && b <= mood.bpm.max;
    if (inRange(detectedBpm)) verdict = t('{bpm} BPM is inside the usual range for this mood.', { bpm: detectedBpm.toFixed(0) });
    else if (inRange(detectedBpm / 2)) verdict = t('At {bpm} BPM, half time ({half}) fits this mood.', { bpm: detectedBpm.toFixed(0), half: (detectedBpm / 2).toFixed(0) });
    else if (inRange(detectedBpm * 2)) verdict = t('At {bpm} BPM, double time ({double}) fits this mood.', { bpm: detectedBpm.toFixed(0), double: (detectedBpm * 2).toFixed(0) });
    else verdict = t('{bpm} BPM is outside the usual {min}-{max} for this mood; that can still work.', { bpm: detectedBpm.toFixed(0), min: mood.bpm.min, max: mood.bpm.max });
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
    delays: [{ label: '1/4', ms: ms(1) }, { label: '1/8', ms: ms(0.5) }, { label: t('1/8 dotted'), ms: ms(0.75) }, { label: t('1/8 triplet'), ms: ms(1 / 3) }, { label: '1/16', ms: ms(0.25) }],
    half: bpm / 2, double: bpm * 2,
  };
}

export function relatedKeys(key: KeyId) {
  return {
    camelot: camelotCode(key),
    relative: engineText(keyName(relativeOf(key))), parallel: engineText(keyName(parallelOf(key))),
    compatible: camelotCompatible(key).map((k) => ({ code: k.code, name: engineText(keyName(k.key)), why: engineText(k.why) })),
  };
}

export const scaleSet = (tonic: number, id: string) => new Set(scalePitchClasses(tonic, scaleById(id)));
export type { Mode };
