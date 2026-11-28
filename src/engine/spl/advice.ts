/**
 * Band-lowering maths for "which band to lower instead of the master fader".
 *
 * With A-weighted band energies E_i and shares p_i = E_i / sum E, lowering band i by g dB multiplies its energy by 10^(-g/10),
 * so the total LAeq changes by
 *   dL = 10 log10(1 - p_i (1 - 10^(-g/10)))            (dB, <= 0 for a cut)
 * and several cuts together by 10 log10(1 - sum_i p_i (1 - 10^(-g_i/10))). This is exact for the energy model (band energies
 * add, the cut scales one band and leaves the others). It says nothing about how a cut sounds; the app decides which bands
 * are acceptable to touch.
 */

const check = (p: number) => { if (!(p >= 0 && p <= 1)) throw new RangeError(`share must be in [0, 1], got ${p}`); };

/** Change in LAeq (dB, negative for a cut) when a band holding share p is lowered by g dB (g < 0 is a boost; g = Infinity mutes). */
export function effectOfCut(p: number, g: number): number {
  check(p);
  if (Number.isNaN(g)) throw new RangeError('cut must be a number');
  const remaining = 1 - p * (1 - 10 ** (-g / 10));
  return remaining > 0 ? 10 * Math.log10(remaining) : -Infinity;
}

/** The largest LAeq drop (dB, >= 0) that one band of share p can give, i.e. muting it: -10 log10(1 - p). */
export function maxDropOf(p: number): number { check(p); return p >= 1 ? Infinity : -10 * Math.log10(1 - p); }

/**
 * Cut g (dB, >= 0) on a band of share p that lowers LAeq by `targetDropDb`. 0 for a target <= 0; Infinity when even muting the
 * band is not enough (target >= maxDropOf(p)).
 */
export function cutNeeded(p: number, targetDropDb: number): number {
  check(p);
  if (Number.isNaN(targetDropDb)) throw new RangeError('target must be a number');
  if (targetDropDb <= 0) return 0;
  const need = 1 - 10 ** (-targetDropDb / 10); // energy fraction to remove
  if (need >= p) return Infinity;
  return -10 * Math.log10(1 - need / p);
}

export interface BandCut {
  /** Index into the shares passed to planCuts. */
  band: number;
  /** Proposed cut, dB (0 < cutDb <= maxCutDb). */
  cutDb: number;
  /** What this cut alone would change, dB (negative). */
  aloneDb: number;
}

export interface CutPlan {
  cuts: BandCut[];
  /** LAeq drop of all cuts together, dB (>= 0). */
  dropDb: number;
  /** True when dropDb reaches the target (within 1e-9 dB). */
  reached: boolean;
}

/**
 * Propose a small set of band cuts that lowers LAeq by `targetDropDb`, each cut at most `maxCutDb`. Greedy from the largest
 * A-weighted contributor: the biggest bands are cut by maxCutDb until the rest of the target fits in one band, which gets just
 * the cut it needs. With one cap for all bands this uses the fewest bands possible, since band i can remove at most
 * p_i (1 - 10^(-maxCut/10)) of the energy, largest p first. When the target cannot be reached the plan cuts as far as
 * `maxBands` and the cap allow and reports reached = false.
 *
 * `shares` may be shares or raw band energies (they are normalised). Ties go to the lower index (deterministic).
 */
export function planCuts(shares: ArrayLike<number>, targetDropDb: number, maxCutDb: number, maxBands = Infinity): CutPlan {
  const e = Array.from(shares);
  if (e.some((v) => !(v >= 0) || !Number.isFinite(v))) throw new RangeError('band energies must be finite and >= 0');
  if (Number.isNaN(targetDropDb) || !(maxCutDb >= 0)) throw new RangeError('target must be a number and maxCutDb >= 0');
  const total = e.reduce((s, v) => s + v, 0);
  const cuts: BandCut[] = [];
  if (targetDropDb <= 0) return { cuts, dropDb: 0, reached: true };
  if (total <= 0 || maxCutDb === 0) return { cuts, dropDb: 0, reached: false };
  const p = e.map((v) => v / total);
  const order = p.map((_, i) => i).sort((a, b) => p[b] - p[a] || a - b);
  const goal = 10 ** (-targetDropDb / 10); // energy fraction to keep
  const capFactor = 1 - 10 ** (-maxCutDb / 10);
  let kept = 1;
  for (const i of order) {
    if (cuts.length >= maxBands || kept <= goal || p[i] === 0) break;
    const room = p[i] * capFactor;
    const need = kept - goal;
    const cutDb = need >= room ? maxCutDb : -10 * Math.log10(1 - need / p[i]);
    kept -= p[i] * (1 - 10 ** (-cutDb / 10));
    cuts.push({ band: i, cutDb, aloneDb: effectOfCut(p[i], cutDb) });
  }
  const dropDb = kept > 0 ? -10 * Math.log10(kept) : Infinity;
  return { cuts, dropDb, reached: dropDb >= targetDropDb - 1e-9 };
}

/** LAeq change (dB) of several cuts together: 10 log10(1 - sum p_i (1 - 10^(-g_i/10))). `shares` are normalised like planCuts. */
export function effectOfCuts(shares: ArrayLike<number>, cuts: readonly { band: number; cutDb: number }[]): number {
  const e = Array.from(shares);
  const total = e.reduce((s, v) => s + v, 0);
  if (!(total > 0)) return 0;
  let kept = 1;
  for (const { band, cutDb } of cuts) kept -= (e[band] / total) * (1 - 10 ** (-cutDb / 10));
  return kept > 0 ? 10 * Math.log10(kept) : -Infinity;
}
