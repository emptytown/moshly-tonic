import { KeyId, Mode, NOTE_NAMES, Relation, keyName, relationBetween } from './theory';

/** Temperley (2005) key profiles, C-rooted. */
const MAJOR = [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0];
const MINOR = [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0];

/** Two candidates closer than this (Pearson r) are reported as "ambiguous". */
export const AMBIGUOUS_MARGIN = 0.08;
/** Softmax temperature used to turn correlations into shares that sum to 1. */
const TEMPERATURE = 0.1;

export interface KeyCandidate {
  key: string;
  tonic: number;
  mode: Mode;
  /** Pearson correlation with the key profile, -1..1. */
  correlation: number;
  /** Softmax share over all 24 keys, sums to 1. */
  score: number;
  relationToTop: Relation;
}

export interface KeyResult {
  candidates: KeyCandidate[];
  /** Correlation gap between the first and second candidate. */
  margin: number;
  /** "clear" only when the margin is at least AMBIGUOUS_MARGIN. */
  verdict: 'clear' | 'ambiguous';
  /** Confidence in 0..1, derived from the margin and the strength of the best match. */
  confidence: number;
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((p, q) => p + q, 0) / n;
  const mb = b.reduce((p, q) => p + q, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    num += x * y; da += x * x; db += y * y;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

const rotate = (p: number[], by: number) => p.map((_, i) => p[(i - by + 12) % 12]);

/** Rank the 24 keys for a 12-bin pitch-class profile (bin 0 = C) and return the best `top`. */
export function estimateKey(chroma: ArrayLike<number>, top = 5): KeyResult {
  const c = Array.from(chroma);
  const all: { id: KeyId; r: number }[] = [];
  for (let t = 0; t < 12; t++) {
    all.push({ id: { tonic: t, mode: 'major' }, r: pearson(c, rotate(MAJOR, t)) });
    all.push({ id: { tonic: t, mode: 'minor' }, r: pearson(c, rotate(MINOR, t)) });
  }
  all.sort((a, b) => b.r - a.r);
  const exps = all.map((x) => Math.exp(x.r / TEMPERATURE));
  const sum = exps.reduce((p, q) => p + q, 0);
  const best = all[0].id;
  const candidates: KeyCandidate[] = all.slice(0, top).map((x, i) => ({
    key: keyName(x.id),
    tonic: x.id.tonic,
    mode: x.id.mode,
    correlation: x.r,
    score: exps[i] / sum,
    relationToTop: relationBetween(best, x.id),
  }));
  const margin = all[0].r - all[1].r;
  const verdict = margin >= AMBIGUOUS_MARGIN ? 'clear' : 'ambiguous';
  const confidence = Math.max(0, Math.min(1, (margin / 0.2) * 0.6 + Math.max(0, all[0].r) * 0.4));
  return { candidates, margin, verdict, confidence };
}

export const tonicName = (pc: number) => NOTE_NAMES[pc];
