/** Spectral descriptors computed from a magnitude spectrum (bins 0 .. n/2). */

/** Magnitude-weighted mean frequency in Hz, ignoring the DC bin. 0 for a silent spectrum. */
export function spectralCentroid(mag: ArrayLike<number>, sr: number, fftSize: number): number {
  let num = 0, den = 0;
  for (let k = 1; k < mag.length; k++) { num += ((k * sr) / fftSize) * mag[k]; den += mag[k]; }
  return den > 0 ? num / den : 0;
}

export interface Peak { freq: number; mag: number }

/**
 * Local maxima of the magnitude spectrum with parabolic interpolation of frequency and height.
 * Peaks below `threshold` (relative to the strongest bin) or outside [minHz, maxHz] are dropped; the `maxPeaks` strongest are kept.
 */
export function spectralPeaks(mag: ArrayLike<number>, sr: number, fftSize: number, opts: { minHz?: number; maxHz?: number; maxPeaks?: number; relThreshold?: number } = {}): Peak[] {
  const { minHz = 100, maxHz = 5000, maxPeaks = 60, relThreshold = 1e-3 } = opts;
  let max = 0;
  for (let k = 0; k < mag.length; k++) if (mag[k] > max) max = mag[k];
  if (max <= 0) return [];
  const floor = max * relThreshold;
  const out: Peak[] = [];
  for (let k = 1; k < mag.length - 1; k++) {
    const m = mag[k];
    if (m < floor || m <= mag[k - 1] || m < mag[k + 1]) continue;
    const a = Math.log(Math.max(mag[k - 1], 1e-12)), b = Math.log(Math.max(m, 1e-12)), c = Math.log(Math.max(mag[k + 1], 1e-12));
    const denom = a - 2 * b + c;
    const p = denom === 0 ? 0 : (0.5 * (a - c)) / denom; // offset in bins, -0.5..0.5
    const freq = ((k + p) * sr) / fftSize;
    if (freq < minHz || freq > maxHz) continue;
    out.push({ freq, mag: Math.exp(b - 0.25 * (a - c) * p) });
  }
  return out.sort((x, y) => y.mag - x.mag).slice(0, maxPeaks);
}
