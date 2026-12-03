/**
 * Viability: before analysing, how likely the key of a selection is to come out right.
 *
 * Analyse once, query anywhere: the chroma of the whole file is computed once (extractChromaOwn), and every selection is
 * answered from the frames it covers, with the same key model as analyse() (overall and bass chroma, 5 s windows, chord-order
 * grammar). The key's own confidence does not know how long the selection is, and length matters most: on real songs the key
 * of 5 s selections was right 58 % of the time and of 40 s ones 94 %, while the confidence stayed at 64-73 %
 * (scripts/eval/selection-viability.ts). So the confidence is recalibrated with the length:
 *
 *   viability = sigmoid(a + b * logit(confidence) + c * log2(seconds / 20))
 *
 * fitted by logistic regression on selections of real songs with known keys (scripts/eval/fit-viability.ts).
 */
import { OWN_KEY_OPTIONS } from './analyse';
import { estimateChordsInKey } from '../../core/chords';
import { stepsOf } from '../../core/function';
import { estimateKey, type KeyOptions } from '../../core/key';
import { bassCoverage, meanChroma, MIN_BASS_COVERAGE, windowChromas } from '../../core/pitch';
import type { ChromaFeatures } from '../../core/types';

/** Fitted coefficients (see the file header). */
export const VIABILITY = { a: -0.026, b: 0.593, c: 0.423 }; // 1966 selections of 18 real songs, 3-60 s; held-out Brier 0.253 -> 0.213

/** Shortest selection that gets a number (below it the key is not worth estimating). */
export const VIABILITY_MIN_SECONDS = 2;

const logit = (p: number) => { const q = Math.min(1 - 1e-4, Math.max(1e-4, p)); return Math.log(q / (1 - q)); };
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** The key analyse() would give for the frames of [start, end] seconds of a file whose features are `f`. */
export function regionKey(f: ChromaFeatures, start: number, end: number, keyOptions: KeyOptions = OWN_KEY_OPTIONS) {
  const a = Math.max(0, Math.floor(start / f.frameSeconds)), b = Math.min(f.chroma.length, Math.ceil(end / f.frameSeconds));
  const chroma = f.chroma.slice(a, b), bass = f.bass.slice(a, b), w = f.energy.slice(a, b);
  const win = Math.max(1, Math.round(5 / f.frameSeconds)), hasBass = bassCoverage(bass, w) >= MIN_BASS_COVERAGE;
  return estimateKey(meanChroma(chroma, w), 5, {
    bass: hasBass ? meanChroma(bass, w) : undefined,
    windows: windowChromas(chroma, w, win),
    bassWindows: hasBass ? windowChromas(bass, w, win) : undefined,
    tuningCents: f.tuningCents,
    steps: hasBass ? stepsOf(estimateChordsInKey(chroma, f.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 })) : undefined,
  }, keyOptions);
}

/** Probability that the key of this selection comes out right, from its key confidence and its length. */
export function viabilityOf(confidence: number, seconds: number, c = VIABILITY): number {
  return sigmoid(c.a + c.b * logit(confidence) + c.c * Math.log2(Math.max(0.5, seconds) / 20));
}

/** Viability of the selection [start, end] (seconds) of a file with features `f`, or null when it is too short or silent. */
export function selectionViability(f: ChromaFeatures, start: number, end: number): { viability: number; key: string } | null {
  const seconds = end - start;
  if (!(seconds >= VIABILITY_MIN_SECONDS)) return null;
  const a = Math.floor(start / f.frameSeconds), b = Math.ceil(end / f.frameSeconds);
  let e = 0; for (let i = Math.max(0, a); i < Math.min(f.energy.length, b); i++) e += f.energy[i];
  if (!(e > 0)) return null;
  const k = regionKey(f, start, end);
  return { viability: viabilityOf(k.confidence, seconds), key: k.candidates[0].key };
}
