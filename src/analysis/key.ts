import { CALIBRATION, FAMILY_CALIBRATION, confidenceOf, type Calibration } from './calibration';
import { CONFORMAL_LEVEL, CONFORMAL_Q, predictionSet } from './conformal';
import { normalise } from './chroma';
import { KeyId, Mode, NOTE_NAMES, Relation, keyName, relationBetween, relativeOf } from './theory';

/** Key profiles, C-rooted. Temperley (2005) and Krumhansl-Kessler (1982). */
const PROFILES = {
  temperley: { major: [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0], minor: [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0] },
  krumhansl: { major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] },
} as const;
export type ProfileName = keyof typeof PROFILES;

export interface KeyOptions {
  profiles: ProfileName[];
  /** Weight of the low-register chroma added to the overall chroma (0 = ignore it). */
  bassWeight: number;
  /** Power applied to each pitch-class value before correlating (1 = none, 0.5 = square root) to tame one loud note. */
  compress: number;
  calibration?: Calibration;
  familyCalibration?: Calibration;
  /** Conformal quantile for the prediction set (see conformal.ts). */
  conformalQ?: number;
}
/** Chosen with scripts/eval/lab.ts on the synthetic corpus: the profile ensemble is as accurate as the best single profile and depends less on one model. */
export const DEFAULT_KEY_OPTIONS: KeyOptions = { profiles: ['temperley', 'krumhansl'], bassWeight: 0.25, compress: 1 };

/** Below this estimated probability of being right, the key is reported as "ambiguous". */
export const CLEAR_CONFIDENCE = 0.6;
/** Used when there are too few windows to measure agreement; deliberately middling. */
export const NEUTRAL_AGREEMENT = 0.5;

export interface KeyCandidate {
  key: string;
  tonic: number;
  mode: Mode;
  /** Mean Pearson correlation with the key profiles, -1..1. */
  correlation: number;
  /** Softmax share over all 24 keys, sums to 1. */
  score: number;
  relationToTop: Relation;
}

export interface KeyResult {
  candidates: KeyCandidate[];
  /** Correlation gap between the first and second candidate. */
  margin: number;
  /** "clear" only when the estimated chance of being right is at least CLEAR_CONFIDENCE. */
  verdict: 'clear' | 'ambiguous';
  /** Estimated probability that the first candidate is exactly right, 0..1. */
  confidence: number;
  /** The winner and its relative key share the same notes. `confidence` here is the chance the key is one of the two. */
  family: { keys: [string, string]; confidence: number; margin: number };
  /** Share of ~5 s windows whose own best key matches the overall best key; null when there were no windows. */
  agreement: number | null;
  /** Recording tuning relative to A = 440 Hz, in cents; null when not measured. */
  tuningCents: number | null;
  /** Smallest set of keys that holds the true key with probability `level` (conformal); size 1 means decisive. */
  set: { keys: string[]; level: number };
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((p, q) => p + q, 0) / n, mb = b.reduce((p, q) => p + q, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}
const rotate = (p: readonly number[], by: number) => p.map((_, i) => p[(i - by + 12) % 12]);

/** All 24 keys ranked best first by mean profile correlation of the (bass-weighted) pitch-class vector. */
export function rankKeys(chroma: ArrayLike<number>, bass: ArrayLike<number> | undefined, o: KeyOptions = DEFAULT_KEY_OPTIONS): { id: KeyId; r: number }[] {
  const shape = (c: ArrayLike<number>) => normalise(Array.from(c, (x) => Math.max(0, x) ** o.compress));
  let v = shape(chroma);
  if (bass && o.bassWeight > 0) { const b = shape(bass); if (b.some((x) => x > 0)) v = v.map((x, i) => x + o.bassWeight * b[i]); }
  const out: { id: KeyId; r: number }[] = [];
  for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as Mode[]) {
    const r = o.profiles.reduce((s, p) => s + pearson(v, rotate(PROFILES[p][mode], t)), 0) / o.profiles.length;
    out.push({ id: { tonic: t, mode }, r });
  }
  return out.sort((a, b) => b.r - a.r);
}

export interface KeyEvidence {
  /** Low-register chroma over the whole region. */
  bass?: ArrayLike<number>;
  /** Per-window chroma (about 5 s each) and, optionally, their bass chroma. */
  windows?: ArrayLike<number>[];
  bassWindows?: ArrayLike<number>[];
  tuningCents?: number;
}

/** Rank the 24 keys for a 12-bin pitch-class profile (bin 0 = C) and return the best `top`. */
export function estimateKey(chroma: ArrayLike<number>, top = 5, ev: KeyEvidence = {}, o: KeyOptions = DEFAULT_KEY_OPTIONS): KeyResult {
  const all = rankKeys(chroma, ev.bass, o);
  const best = all[0].id;
  const exps = all.map((x) => Math.exp(x.r / 0.1));
  const sum = exps.reduce((p, q) => p + q, 0);
  const candidates: KeyCandidate[] = all.slice(0, top).map((x, i) => ({
    key: keyName(x.id), tonic: x.id.tonic, mode: x.id.mode, correlation: x.r, score: exps[i] / sum, relationToTop: relationBetween(best, x.id),
  }));
  const margin = all[0].r - all[1].r;
  let agreement: number | null = null;
  if (ev.windows && ev.windows.length > 1) {
    const hits = ev.windows.filter((w, i) => { const r = rankKeys(w, ev.bassWindows?.[i], o)[0].id; return r.tonic === best.tonic && r.mode === best.mode; }).length;
    agreement = hits / ev.windows.length;
  }
  const agr = agreement ?? NEUTRAL_AGREEMENT;
  const strength = Math.max(0, all[0].r);
  const confidence = confidenceOf({ margin, strength, agreement: agr }, o.calibration ?? CALIBRATION);
  const rel = relativeOf(best);
  const rRel = all.find((x) => x.id.tonic === rel.tonic && x.id.mode === rel.mode)!.r;
  const rOther = all.find((x) => !(x.id.tonic === best.tonic && x.id.mode === best.mode) && !(x.id.tonic === rel.tonic && x.id.mode === rel.mode))!.r;
  const familyMargin = Math.max(all[0].r, rRel) - rOther;
  const familyConfidence = confidenceOf({ margin: familyMargin, strength, agreement: agr }, o.familyCalibration ?? FAMILY_CALIBRATION);
  return {
    set: { keys: predictionSet(all, o.conformalQ ?? CONFORMAL_Q.essentia).map((x) => keyName(x.id)), level: CONFORMAL_LEVEL },
    candidates, margin, verdict: confidence >= CLEAR_CONFIDENCE ? 'clear' : 'ambiguous', confidence, agreement, tuningCents: ev.tuningCents ?? null,
    family: { keys: [keyName(best), keyName(rel)], confidence: Math.max(familyConfidence, confidence), margin: familyMargin },
  };
}

export const tonicName = (pc: number) => NOTE_NAMES[pc];
