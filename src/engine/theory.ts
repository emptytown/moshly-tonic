/** Music-theory tables and pure helpers. No audio, no I/O: everything here is unit-tested. */

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export type Mode = 'major' | 'minor';
export interface KeyId {
  tonic: number; // pitch class 0..11, C = 0
  mode: Mode;
}

export const keyName = (k: KeyId): string => `${NOTE_NAMES[k.tonic]} ${k.mode}`;

export const relativeOf = (k: KeyId): KeyId =>
  k.mode === 'major' ? { tonic: (k.tonic + 9) % 12, mode: 'minor' } : { tonic: (k.tonic + 3) % 12, mode: 'major' };

export const parallelOf = (k: KeyId): KeyId => ({ tonic: k.tonic, mode: k.mode === 'major' ? 'minor' : 'major' });

export type Relation = 'same' | 'relative' | 'parallel' | 'fifth' | 'other';

export function relationBetween(a: KeyId, b: KeyId): Relation {
  if (a.tonic === b.tonic && a.mode === b.mode) return 'same';
  const rel = relativeOf(a);
  if (rel.tonic === b.tonic && rel.mode === b.mode) return 'relative';
  if (a.tonic === b.tonic) return 'parallel';
  const d = (b.tonic - a.tonic + 12) % 12;
  if (a.mode === b.mode && (d === 7 || d === 5)) return 'fifth';
  return 'other';
}

/* ---------- Camelot wheel ---------- */

/** Camelot number 1..12 for a key. Fifth up = +1; C major = 8B, A minor = 8A. */
export function camelotNumber(k: KeyId): number {
  const majorTonic = k.mode === 'major' ? k.tonic : (k.tonic + 3) % 12;
  return ((8 + ((majorTonic * 7) % 12) - 1) % 12) + 1;
}

export const camelotCode = (k: KeyId): string => `${camelotNumber(k)}${k.mode === 'major' ? 'B' : 'A'}`;

/** Keys one step from the given key on the wheel: same number other letter, and ±1 on the same letter. */
export function camelotCompatible(k: KeyId): { code: string; key: KeyId; why: string }[] {
  const n = camelotNumber(k);
  const letter = k.mode === 'major' ? 'B' : 'A';
  const all: KeyId[] = [];
  for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as Mode[]) all.push({ tonic: t, mode });
  const find = (num: number, l: string) => all.find((x) => camelotNumber(x) === num && (x.mode === 'major' ? 'B' : 'A') === l)!;
  const wrap = (x: number) => ((x - 1 + 12) % 12) + 1;
  const other = letter === 'A' ? 'B' : 'A';
  return [
    { key: find(n, other), why: k.mode === 'major' ? 'relative minor' : 'relative major' },
    { key: find(wrap(n + 1), letter), why: 'fifth up' },
    { key: find(wrap(n - 1), letter), why: 'fifth down' },
  ].map((x) => ({ ...x, code: camelotCode(x.key) }));
}

export interface Transposition {
  semitones: number;
  key: string;
  camelot: string;
  /** True when the transposed key sits next to the original key on the Camelot wheel. */
  mixesWithOriginal: boolean;
}

export function transpositions(k: KeyId, range = 6): Transposition[] {
  const compat = new Set(camelotCompatible(k).map((c) => c.code));
  const out: Transposition[] = [];
  for (let s = -range; s <= range; s++) {
    if (s === 0) continue;
    const t: KeyId = { tonic: (((k.tonic + s) % 12) + 12) % 12, mode: k.mode };
    out.push({ semitones: s, key: keyName(t), camelot: camelotCode(t), mixesWithOriginal: compat.has(camelotCode(t)) });
  }
  return out;
}

/* ---------- Scales ---------- */

export interface ScaleDef {
  id: string;
  name: string;
  intervals: number[];
}

export const SCALES: ScaleDef[] = [
  { id: 'major', name: 'major (ionian)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'natural-minor', name: 'natural minor (aeolian)', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', name: 'dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locrian', name: 'locrian', intervals: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'harmonic-minor', name: 'harmonic minor', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodic-minor', name: 'melodic minor', intervals: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'phrygian-dominant', name: 'phrygian dominant', intervals: [0, 1, 4, 5, 7, 8, 10] },
  { id: 'major-pentatonic', name: 'major pentatonic', intervals: [0, 2, 4, 7, 9] },
  { id: 'minor-pentatonic', name: 'minor pentatonic', intervals: [0, 3, 5, 7, 10] },
  { id: 'blues', name: 'blues', intervals: [0, 3, 5, 6, 7, 10] },
];

export const scaleById = (id: string): ScaleDef => {
  const s = SCALES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown scale ${id}`);
  return s;
};

export const scalePitchClasses = (tonic: number, scale: ScaleDef): number[] => scale.intervals.map((i) => (tonic + i) % 12);

export interface ScaleFit {
  id: string;
  name: string;
  tonic: string;
  /** Share of the pitch-class energy that falls inside the scale, 0..1. */
  coverage: number;
}

const normalise = (c: ArrayLike<number>): number[] => {
  const a = Array.from(c, (x) => Math.max(0, x));
  const s = a.reduce((p, q) => p + q, 0);
  return s > 0 ? a.map((x) => x / s) : a.map(() => 0);
};

/**
 * The chroma above its noise floor: a seven-note scale leaves five pitch classes out, so the mean of the five weakest values is
 * what every note gets from overtones, reverb and noise. Without removing it no scale reaches a high coverage on a real mix
 * (the own engine's chroma has a ~4-5 % floor on every note), and the comparison between modes is dominated by that floor.
 */
export function aboveFloor(chroma: ArrayLike<number>): number[] {
  const c = normalise(chroma);
  const floor = [...c].sort((a, b) => a - b).slice(0, 5).reduce((p, q) => p + q, 0) / 5;
  return normalise(c.map((x) => Math.max(0, x - floor)));
}

/** Scales on the given tonic whose notes account for at least `minCoverage` of the detected pitch-class energy above the noise floor. */
export function compatibleScales(tonic: number, chroma: ArrayLike<number>, minCoverage = 0.85): ScaleFit[] {
  const c = aboveFloor(chroma);
  return SCALES.map((s) => ({
    id: s.id,
    name: `${NOTE_NAMES[tonic]} ${s.name}`,
    tonic: NOTE_NAMES[tonic],
    coverage: scalePitchClasses(tonic, s).reduce((p, pc) => p + c[pc], 0),
  }))
    .filter((f) => f.coverage >= minCoverage)
    .sort((a, b) => b.coverage - a.coverage || a.name.localeCompare(b.name));
}

export interface OutOfScaleNote {
  note: string;
  share: number;
}

/** Pitch classes that carry at least `minShare` of the energy but are not in the scale. */
export function outOfScaleNotes(tonic: number, scale: ScaleDef, chroma: ArrayLike<number>, minShare = 0.05): OutOfScaleNote[] {
  const c = normalise(chroma);
  const inside = new Set(scalePitchClasses(tonic, scale));
  const out: OutOfScaleNote[] = [];
  for (let pc = 0; pc < 12; pc++) if (!inside.has(pc) && c[pc] >= minShare) out.push({ note: NOTE_NAMES[pc], share: c[pc] });
  return out.sort((a, b) => b.share - a.share);
}

/* ---------- Scale suggestions by goal ---------- */

export type Goal = 'dark' | 'pop' | 'modern' | 'tense';
export const GOALS: Goal[] = ['dark', 'pop', 'modern', 'tense'];

export interface GoalSuggestion {
  goal: Goal;
  scaleId: string;
  scale: string;
  why: string;
  /** Always true: these are stylistic conventions, not guarantees. */
  convention: true;
}

const BY_MODE: Record<Mode, Record<Goal, { scaleId: string; why: string }>> = {
  minor: {
    dark: { scaleId: 'phrygian', why: 'The flat 2nd sits a semitone above the tonic and adds weight.' },
    pop: { scaleId: 'natural-minor', why: 'Familiar, stable and easy to sing over.' },
    modern: { scaleId: 'dorian', why: 'The natural 6th keeps the minor feel but lifts the mood.' },
    tense: { scaleId: 'harmonic-minor', why: 'The raised 7th pulls hard towards the tonic.' },
  },
  major: {
    dark: { scaleId: 'natural-minor', why: 'Borrowing the parallel minor darkens a major tonic.' },
    pop: { scaleId: 'major', why: 'The plain major scale is the default sound of most pop.' },
    modern: { scaleId: 'lydian', why: 'The raised 4th gives a bright, open, floating colour.' },
    tense: { scaleId: 'phrygian-dominant', why: 'The flat 2nd over a major tonic chord is unstable and dramatic.' },
  },
};

export function suggestByGoal(k: KeyId): GoalSuggestion[] {
  return GOALS.map((goal) => {
    const e = BY_MODE[k.mode][goal];
    return { goal, scaleId: e.scaleId, scale: `${NOTE_NAMES[k.tonic]} ${scaleById(e.scaleId).name}`, why: e.why, convention: true as const };
  });
}
