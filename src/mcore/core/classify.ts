export type MaterialType = 'one-shot' | 'loop' | 'song';

export interface ClassifyInput {
  /** Duration of the whole file in seconds. */
  durationSeconds: number;
  /** Onsets per second inside the analysed region. */
  onsetRate: number;
  /** Estimated tempo, if any. */
  bpm: number | null;
  /** Tempo confidence 0..1. */
  bpmConfidence: number;
  /** Mean energy of the last third divided by that of the first third (≈ decay). */
  tailToHeadEnergy: number;
}

export interface ClassifyResult {
  type: MaterialType;
  confidence: number;
  scores: Record<MaterialType, number>;
  reason: string;
}

const BAR_COUNTS = [1, 2, 4, 8, 16, 32];

/** How well the length divides into whole bars (0..1). 1 = exactly a whole number of bars. */
export function barFit(durationSeconds: number, bpm: number): { fit: number; bars: number } {
  const bars = (durationSeconds * bpm) / 240;
  let best = { fit: 0, bars: 0 };
  for (const n of BAR_COUNTS) {
    const err = Math.abs(bars - n) / n;
    const fit = Math.max(0, 1 - err / 0.06);
    if (fit > best.fit) best = { fit, bars: n };
  }
  return best;
}

/**
 * Heuristic, deterministic classifier. The thresholds are documented in the README and are
 * deliberately simple: a one-shot is short and decays, a loop is short and fits whole bars,
 * a song is long. Confidence is the softmax share of the winning class.
 */
export function classifyMaterial(i: ClassifyInput): ClassifyResult {
  const d = i.durationSeconds;
  let one = 0, loop = 0, song = 0;

  // One-shot: very short, few onsets, energy that dies away.
  one += d < 2.5 ? 3 : d < 6 ? 1 : -2;
  one += i.onsetRate < 1.2 ? 1 : -1;
  one += i.tailToHeadEnergy < 0.35 ? 1 : -0.5;

  // Loop: moderate length that divides into whole bars at a believable tempo.
  if (i.bpm && i.bpmConfidence > 0.3 && d >= 1.5) {
    const { fit } = barFit(d, i.bpm);
    loop += fit * 3 * Math.max(0.5, i.bpmConfidence);
  }
  loop += d >= 1.5 && d <= 40 ? 1 : -2;
  loop += i.onsetRate >= 1.2 ? 0.5 : -0.5;

  // Song: long material.
  song += d >= 60 ? 3 : d >= 40 ? 2 : d >= 25 ? 0.5 : -2;
  song += d > 40 && !(i.bpm && barFit(d, i.bpm).fit > 0.8) ? 0.5 : 0;

  const scores = { 'one-shot': one, loop, song } as Record<MaterialType, number>;
  // Heuristic scores are not log-odds: halve them so a clear case reads as ~80-90 %, not 99 %.
  const exps = Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Math.exp(v / 2)]));
  const total = Object.values(exps).reduce((p, q) => p + q, 0);
  const shares = Object.fromEntries(Object.entries(exps).map(([k, v]) => [k, v / total])) as Record<MaterialType, number>;
  const type = (Object.keys(shares) as MaterialType[]).sort((a, b) => shares[b] - shares[a])[0];
  const reason =
    type === 'one-shot' ? 'Short with a decaying envelope and few onsets.'
    : type === 'loop' ? 'Short and its length fits a whole number of bars.'
    : 'Long material that does not repeat as a single bar-aligned unit.';
  return { type, confidence: shares[type], scores: shares, reason };
}
