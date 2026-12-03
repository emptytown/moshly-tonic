/** Pure helpers on spectral peaks and 12-bin pitch-class vectors (bin 0 = C). Unit-tested. */

export interface PeakFrame { f: Float32Array; m: Float32Array }

export const C4_HZ = 261.6255653005986;

/**
 * Tuning offset of the recording in cents relative to A = 440 Hz, from the magnitude-weighted circular mean of how far
 * each spectral peak sits from the nearest equal-tempered semitone. Returns 0 when the peaks do not agree on an
 * offset (noise, drums), because a wrong correction is worse than none.
 */
export function estimateTuningCents(frames: PeakFrame[], minHz = 100, maxHz = 2000): number {
  let re = 0, im = 0, total = 0, sq = 0;
  for (const { f, m } of frames) {
    for (let i = 0; i < f.length; i++) {
      if (f[i] < minHz || f[i] > maxHz) continue;
      const a = 2 * Math.PI * 12 * Math.log2(f[i] / 440);
      re += m[i] * Math.cos(a); im += m[i] * Math.sin(a); total += m[i]; sq += m[i] * m[i];
    }
  }
  if (total <= 0) return 0;
  // Is the pull of the peaks towards one offset real, or what chance gives? With no tuning at all the resultant length R
  // follows a Rayleigh law, R^2 * n ~ Exp(1) for n independent peaks, so a fixed floor on R (it was 0.2) is wrong in both
  // directions: it rejects a clearly detuned recording whose peaks straddle the +-50 cent wrap (a real file gave R = 0.19
  // from ~10^4 peaks, null R about 0.02) and would accept a weak pull from a handful of peaks. Peaks in one frame are
  // harmonics of the same notes, so they count as a tenth of an independent observation each.
  const r = Math.hypot(re, im) / total, nEff = (total * total) / sq / 10;
  if (nEff * r * r < 12) return 0;
  const cents = (Math.atan2(im, re) / (2 * Math.PI)) * 100;
  return Math.max(-50, Math.min(50, cents));
}

/** Frequency of C4 once the recording's tuning offset is taken into account: use as HPCP reference. */
export const tunedC4 = (cents: number) => C4_HZ * 2 ** (cents / 1200);

/** Weighted mean of per-frame 12-bin vectors over [from, to). */
export function meanChroma(frames: ArrayLike<number>[], weights: ArrayLike<number>, from = 0, to = frames.length): number[] {
  const out = new Array(12).fill(0);
  let w = 0;
  for (let i = from; i < Math.min(to, frames.length); i++) {
    w += weights[i];
    for (let k = 0; k < 12; k++) out[k] += frames[i][k] * weights[i];
  }
  return w > 0 ? out.map((x) => x / w) : out;
}

/** Mean chroma of consecutive windows of `windowFrames` frames; the last short window is merged into the previous one. */
export function windowChromas(frames: ArrayLike<number>[], weights: ArrayLike<number>, windowFrames: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < frames.length; i += windowFrames) {
    const end = frames.length - (i + windowFrames) < windowFrames / 2 ? frames.length : Math.min(frames.length, i + windowFrames);
    out.push(meanChroma(frames, weights, i, end));
    if (end === frames.length) break;
  }
  return out;
}

export const normalise = (c: ArrayLike<number>): number[] => {
  const a = Array.from(c, (x) => Math.max(0, x));
  const s = a.reduce((p, q) => p + q, 0);
  return s > 0 ? a.map((x) => x / s) : a.map(() => 0);
};

/**
 * Share of the (energy-weighted) frames that have a bass note, 0..1. A bass line is evidence for the key only when there is one:
 * in every song of the real-audio set it sounds in 92-100 % of the frames, while in an a cappella or solo line the "bass" is just
 * the lowest notes of the melody (a sung B-flat3 at the end of a C minor phrase, 29 %), which would pull the key towards them.
 */
export function bassCoverage(bass: ArrayLike<number>[], weights: ArrayLike<number>, from = 0, to = bass.length): number {
  let w = 0, has = 0;
  for (let i = from; i < Math.min(to, bass.length); i++) {
    w += weights[i];
    let s = 0; for (let k = 0; k < 12; k++) s += bass[i][k];
    if (s > 0) has += weights[i];
  }
  return w > 0 ? has / w : 0;
}

/** Below this bass coverage the bass chroma is left out of the key evidence (see bassCoverage). */
export const MIN_BASS_COVERAGE = 0.5;
