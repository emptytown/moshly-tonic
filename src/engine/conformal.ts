/**
 * Split conformal prediction for the key.
 *
 * Instead of one key with a percentage, answer with the smallest set of keys that contains the true key with probability at least
 * 1 - alpha. The nonconformity score of a clip is the gap between the best profile correlation and the true key's: s = r_top - r_true
 * (0 when the top key is right). The conformal quantile q of those gaps on a calibration set gives the rule "keep every key whose
 * correlation is within q of the best". If new clips are exchangeable with the calibration clips, the true key is in the set with
 * probability >= 1 - alpha, whatever the model: no assumption on the shape of the scores.
 *
 * The guarantee is only as good as the calibration data. These constants come from the synthetic corpus (`pnpm eval:conformal`),
 * so on real music the coverage is a claim to check, not a fact. Every confirmed real song makes the calibration set more honest.
 */

/** Smallest score s_(k) with k = ceil((n + 1)(1 - alpha)): the finite-sample-corrected conformal quantile. */
export function conformalQuantile(scores: number[], alpha: number): number {
  const n = scores.length;
  if (n === 0) return Infinity;
  const k = Math.ceil((n + 1) * (1 - alpha));
  if (k > n) return Infinity; // not enough calibration data for this alpha: the honest set is "every key"
  return [...scores].sort((a, b) => a - b)[k - 1];
}

/** Keys (from a list ranked best first) whose correlation is within q of the best. Always contains the best. */
export function predictionSet<T extends { r: number }>(ranked: T[], q: number): T[] {
  if (!ranked.length) return [];
  const top = ranked[0].r;
  return ranked.filter((x, i) => i === 0 || top - x.r <= q);
}

/** Conformal quantiles at alpha = 0.10 (a 90 % set), fitted by scripts/eval/conformal.ts. */
export const CONFORMAL_LEVEL = 0.9;
/** hpcp: chroma from a spectral-peak HPCP front-end living outside the engine; own: this engine's own chroma (chroma.ts). */
export const CONFORMAL_Q = { hpcp: 0.189, own: 0.050 };

/**
 * Mondrian conformal: one quantile per mode of the top key, fitted by scripts/eval/calibrate-scores.ts on the synthetic corpus for
 * the own engine. A single quantile under-covered when the top key is major (86 % on a fresh corpus) and over-covered when it is
 * minor; per mode: 95 % and 100 %, with single-key sets for a minor top.
 */
export const CONFORMAL_Q_BY_MODE = { own: { major: 0.078, minor: 0.05 } };
// The fitted minor quantile was 0: on the synthetic corpus a minor top key was never wrong. Real music disagrees (Hallelujah's
// C-Am verse reads A minor at 56 % vs C major 44 %, and a 0 quantile left C major out of the set), so a per-mode quantile is
// never allowed below the single, all-mode one (0.050): Mondrian sets may widen for a mode, not shrink below the pooled level.
