// Small exact statistics for the evaluation scripts.

/** log of n choose k */
const lchoose = (n: number, k: number) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };
/** P(X <= k) for X ~ Binomial(n, p). */
export function binomCdf(k: number, n: number, p: number): number {
  if (k < 0) return 0; if (k >= n) return 1; if (p <= 0) return 1; if (p >= 1) return 0;
  let s = 0; for (let i = 0; i <= k; i++) s += Math.exp(lchoose(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return Math.min(1, s);
}
/**
 * Clopper-Pearson exact confidence interval for a proportion k/n (two-sided, level 1 - a). With few songs this is the honest
 * statement: 13/13 covered does not mean 100 %, it means "at least 75 % with 95 % confidence".
 */
export function clopperPearson(k: number, n: number, a = 0.05): [number, number] {
  const solve = (f: (p: number) => number) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return (lo + hi) / 2; };
  const lower = k === 0 ? 0 : solve((p) => 1 - binomCdf(k - 1, n, p) - a / 2 < 0 ? 1 : -1);
  const upper = k === n ? 1 : solve((p) => binomCdf(k, n, p) - a / 2 > 0 ? 1 : -1);
  return [lower, upper];
}
/** Songs needed to measure a coverage near `p` within +-`half` at 95 % (normal approximation). */
export const songsNeeded = (p: number, half: number) => Math.ceil((1.96 ** 2 * p * (1 - p)) / half ** 2);
