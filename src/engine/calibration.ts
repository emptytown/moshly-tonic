/**
 * Confidence = estimated probability that a claim is right, from a logistic model on observable features:
 *   margin    gap in profile correlation to the runner-up (for the exact key: the second key; for the family: the best key
 *             that is neither the winner nor its relative)
 *   strength  correlation of the winner with the audio's pitch-class profile
 *   agreement share of ~5 s windows whose own best key equals the overall winner
 * Two claims are scored separately:
 *   exact   "the key is exactly X"                     (e.g. A minor)
 *   family  "the key is X or its relative (same notes)" (A minor or C major)
 * Coefficients are written by `pnpm eval:calibrate` and checked with cross-validation (README, "Key confidence").
 * They are fitted on the synthetic corpus unless you recalibrate on your own labelled files, so absolute numbers on real
 * music need care; the ordering (higher = more likely right) is what matters.
 */
export interface Calibration { bias: number; margin: number; strength: number; agreement: number }

export const CALIBRATION: Calibration = { bias: -2.754, margin: 11.627, strength: 3.179, agreement: 0.694 };
export const FAMILY_CALIBRATION: Calibration = { bias: -2.491, margin: 16.057, strength: 4.025, agreement: 0.886 };

export interface KeyFeatures { margin: number; strength: number; agreement: number }

export const MIN_CONFIDENCE = 0.03;
export const MAX_CONFIDENCE = 0.97;

/**
 * A near-tie between two candidates can be right about half the time at best, whatever else looks good: a constant tone, for
 * example, agrees with itself in every window. So confidence is capped by the margin: 50 % at no margin, no cap from FULL_MARGIN up.
 */
export const FULL_MARGIN = 0.15;
export const marginCap = (margin: number) => 0.5 + 0.5 * Math.min(1, Math.max(0, margin) / FULL_MARGIN);

export function confidenceOf(f: KeyFeatures, c: Calibration): number {
  const z = c.bias + c.margin * f.margin + c.strength * f.strength + c.agreement * f.agreement;
  const p = 1 / (1 + Math.exp(-z));
  return Math.max(MIN_CONFIDENCE, Math.min(MAX_CONFIDENCE, p, marginCap(f.margin)));
}
