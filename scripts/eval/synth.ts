// Deterministic synthetic "songs" with a known key, for regression and calibration.
// Chord progressions in all 24 keys, bass line, melody (with some out-of-key passing notes), drums,
// three timbres, random tempo and a global detune. It is much easier than real music, so absolute
// accuracy here says nothing about real recordings; it exists to compare algorithm versions and to
// check that confidence tracks correctness. Real accuracy needs `pnpm eval` on labelled files.
import type { KeyId } from '../../src/analysis/theory';

export const SR = 44100;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
/**
 * Scale-degree progressions (0 = tonic). 14 = major triad on degree 4 (the V of harmonic minor).
 * "ambiguous" ones use exactly the chords of the relative key (Am F C G is also vi IV I V in C major), so
 * only the emphasis on the tonic can tell them apart. "decisive" ones contain a dominant resolving to the tonic.
 */
const PROGRESSIONS = {
  major: [[0, 4, 5, 3], [0, 5, 3, 4], [1, 4, 0, 0], [0, 3, 4, 0]],
  minor: [[0, 5, 2, 6], [0, 3, 14, 0], [0, 5, 14, 0], [0, 6, 5, 14]],
};
export const PROGRESSION_KIND: Record<'major' | 'minor', ('ambiguous' | 'decisive')[]> = {
  major: ['ambiguous', 'ambiguous', 'decisive', 'decisive'],
  minor: ['ambiguous', 'decisive', 'decisive', 'decisive'],
};
export type Timbre = 'saw' | 'piano' | 'pad';
export const TIMBRES: Timbre[] = ['saw', 'piano', 'pad'];

export interface ClipSpec { key: KeyId; progression: number; timbre: Timbre; bpm: number; detuneCents: number; seed: number; seconds: number }

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hz = (midi: number, detune: number) => 440 * 2 ** ((midi - 69) / 12 + detune / 1200);

export function addNote(buf: Float32Array, start: number, dur: number, f: number, amp: number, timbre: Timbre) {
  const n = Math.min(buf.length - start, Math.round((dur + 0.15) * SR));
  if (n <= 0) return;
  const harm = timbre === 'saw' ? 10 : timbre === 'piano' ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env: number, s = 0;
    if (timbre === 'piano') env = Math.min(1, t / 0.004);
    else { const att = timbre === 'pad' ? 0.15 : 0.01; env = Math.min(1, t / att) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / 0.15)); }
    for (let h = 1; h <= harm; h++) {
      if (timbre === 'piano') { const fh = f * h * Math.sqrt(1 + 0.0003 * h * h); s += (1 / h ** 1.2) * Math.exp(-t * (1.6 + h * 0.9)) * Math.sin(2 * Math.PI * fh * t); }
      else if (timbre === 'pad') s += (1 / h) * 0.5 * (Math.sin(2 * Math.PI * f * h * 1.0035 * t) + Math.sin(2 * Math.PI * f * h * 0.9965 * t));
      else s += (1 / h) * Math.sin(2 * Math.PI * f * h * t);
    }
    buf[start + i] += amp * env * s;
  }
}

export function makeClip(spec: ClipSpec): Float32Array {
  const rand = rng(spec.seed);
  const out = new Float32Array(Math.round(spec.seconds * SR));
  const scale = spec.key.mode === 'major' ? MAJOR : MINOR;
  const prog = PROGRESSIONS[spec.key.mode][spec.progression % 4];
  const beat = 60 / spec.bpm;
  const root = 48 + spec.key.tonic; // C3 + tonic
  const note = (deg: number, oct = 0) => root + scale[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct);
  const beats = Math.floor(spec.seconds / beat);
  let melody = 7;
  for (let b = 0; b < beats; b++) {
    const t0 = Math.round(b * beat * SR);
    const chordDeg = prog[Math.floor(b / 4) % prog.length];
    if (b % 4 === 0) {
      const major5 = chordDeg === 14;
      const tones = major5 ? [root + scale[4], root + scale[4] + 4, root + scale[4] + 7] : [0, 2, 4].map((d) => note(chordDeg + d));
      for (const m of tones) addNote(out, t0, beat * 4, hz(m, spec.detuneCents), 0.16, spec.timbre);
    }
    if (b % 2 === 0) addNote(out, t0, beat * 1.8, hz((chordDeg === 14 ? root + scale[4] : note(chordDeg)) - 24, spec.detuneCents), 0.3, spec.timbre === 'pad' ? 'saw' : spec.timbre);
    if (b % 16 === 0) addNote(out, t0, beat * 2, hz(root + 12, spec.detuneCents), 0.14, spec.timbre === 'pad' ? 'saw' : spec.timbre); // melody lands on the tonic at the start of each cycle
    else if (rand() < 0.75) {
      melody = Math.max(3, Math.min(13, melody + Math.round((rand() - 0.5) * 4)));
      let m = note(melody);
      if (rand() < 0.1) m += rand() < 0.5 ? 1 : -1; // chromatic passing note
      addNote(out, t0, beat * 0.9, hz(m, spec.detuneCents), 0.12, spec.timbre === 'pad' ? 'saw' : spec.timbre);
    }
    for (let i = 0; i < 0.12 * SR && t0 + i < out.length; i++) out[t0 + i] += 0.35 * Math.sin(2 * Math.PI * 55 * (i / SR)) * Math.exp(-i / (0.05 * SR)); // kick
    const half = t0 + Math.round(beat * 0.5 * SR);
    for (let i = 0; i < 0.04 * SR && half + i < out.length; i++) out[half + i] += 0.06 * (rand() * 2 - 1) * Math.exp(-i / (0.01 * SR)); // hat
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] += 0.003 * (rand() * 2 - 1); peak = Math.max(peak, Math.abs(out[i])); }
  const g = 0.8 / (peak || 1);
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

/** 24 keys x `per` variants. Variants cycle through progressions and timbres with random tempo and detune. */
export function corpus(per = 4, seconds = 20, seedOffset = 0): ClipSpec[] {
  const specs: ClipSpec[] = [];
  const rand = rng(12345 + seedOffset);
  for (let tonic = 0; tonic < 12; tonic++) for (const mode of ['major', 'minor'] as const) for (let v = 0; v < per; v++) {
    specs.push({ key: { tonic, mode }, progression: v, timbre: TIMBRES[(tonic + v) % 3], bpm: 85 + Math.round(rand() * 45), detuneCents: Math.round((rand() - 0.5) * 70), seed: seedOffset + tonic * 100 + (mode === 'major' ? 0 : 50) + v, seconds });
  }
  return specs;
}
