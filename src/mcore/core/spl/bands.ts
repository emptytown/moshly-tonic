/**
 * Fractional-octave bands (1/1 and 1/3 octave) by the base-10 design of IEC 61260-1:2014 (also ANSI S1.11):
 *   octave ratio G = 10^(3/10); exact mid-band frequency f_m = 1000 G^(x/b) for b = 1 or 3 (odd b);
 *   band edges f_m G^(-1/(2b)) and f_m G^(+1/(2b)).
 * For 1/3 octave, G^(x/3) = 10^(x/10), so the centres are 10^(n/10) Hz (n = 10 ... 43 covers 10 Hz to 20 kHz).
 *
 * Analysis is FFT power summation: Welch-averaged Hann power spectrum, each bin added to the band that holds its frequency,
 * weighting applied per bin with the analytic curve (exact at every bin). Simple and good enough to rank bands, with known
 * limits compared with an IEC 61260 filter bank (IIR, e.g. Butterworth order 3 per band, multirate for low bands):
 * - the band edges are rectangular, so the filter shape and its tolerance mask are not reproduced;
 * - low bands hold few bins (at 44.1 kHz and N = 8192 bins are 5.4 Hz apart, the 20 Hz third-octave is 4.6 Hz wide, so it can
 *   hold one bin or none); `bins` tells how many, and a band with none reads 0;
 * - a tone near an edge leaks a little into the next band through the Hann main lobe;
 * - the result is a block average, not a time-weighted band level.
 * Not certified: no IEC 61260 class claim.
 */
import { FFT } from '../fft';
import { hann } from '../window';
import { analyticWeightingPower, type Weighting } from './weighting';

export type BandFraction = 1 | 3;

/** Octave ratio of the base-10 design. */
export const OCTAVE_RATIO = 10 ** 0.3;

export interface Band {
  /** Exact mid-band frequency, Hz. */
  centre: number;
  /** Nominal label (10, 12.5, 16, 20, 25, 31.5, 40, 50, 63, 80 times a power of ten). */
  nominal: number;
  lower: number;
  upper: number;
}

const NOMINAL_MANTISSA = [1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8];

/** Bands of the given fraction whose exact centre lies in [fmin, fmax] (defaults: 10 Hz to 20 kHz). */
export function fractionalOctaveBands(fraction: BandFraction, fmin = 10, fmax = 20000): Band[] {
  const out: Band[] = [];
  const step = fraction === 3 ? 1 : 3; // in tenths of a decade: 1/3 octave = 10^(1/10), octave = 10^(3/10)
  const half = OCTAVE_RATIO ** (1 / (2 * fraction));
  // n indexes 10^(n/10) Hz; octave centres are the n that are multiples of 3 (n = 30 is 1 kHz)
  for (let n = Math.ceil((10 * Math.log10(fmin)) / step - 1e-9) * step; ; n += step) {
    const centre = 10 ** (n / 10);
    if (centre > fmax * (1 + 1e-9)) break;
    if (centre < fmin * (1 - 1e-9)) continue;
    const decade = Math.floor(n / 10), m = ((n % 10) + 10) % 10;
    out.push({ centre, nominal: Number((NOMINAL_MANTISSA[m] * 10 ** decade).toPrecision(4)), lower: centre / half, upper: centre * half });
  }
  return out;
}

export interface BandLevel extends Band {
  /** Mean-square power in the band (same units as meanSquare of the samples, i.e. full scale squared), after weighting. */
  power: number;
  /** FFT bins summed into the band. */
  bins: number;
}

export interface BandOptions {
  fraction?: BandFraction;
  /** Frequency weighting applied per bin (default 'Z': none). */
  weighting?: Weighting;
  /** FFT size, a power of two (default 8192). The signal must be at least this long. */
  fftSize?: number;
  fmin?: number;
  fmax?: number;
}

/**
 * Average band powers of a block of samples. Welch: Hann frames of `fftSize` with 50 % overlap, power spectra averaged, scaled
 * so the bins of one spectrum sum to the mean square of the signal (Parseval). For a stationary signal the band powers then add
 * up to its mean square (minus what falls outside the bands).
 */
export function bandPowers(samples: ArrayLike<number>, sampleRate: number, opts: BandOptions = {}): BandLevel[] {
  const { fraction = 3, weighting = 'Z', fftSize = 8192, fmin = 10, fmax = Math.min(20000, sampleRate / 2) } = opts;
  if (samples.length < fftSize) throw new RangeError(`need at least ${fftSize} samples, got ${samples.length}`);
  const fft = new FFT(fftSize);
  const win = hann(fftSize);
  let wsum = 0;
  for (let i = 0; i < fftSize; i++) wsum += win[i] * win[i];
  const half = fftSize / 2, hop = fftSize / 2;
  const spec = new Float64Array(half + 1);
  const re = new Float64Array(fftSize), im = new Float64Array(fftSize);
  let frames = 0;
  for (let start = 0; start + fftSize <= samples.length; start += hop) {
    for (let i = 0; i < fftSize; i++) { re[i] = samples[start + i] * win[i]; im[i] = 0; }
    fft.transform(re, im);
    for (let k = 0; k <= half; k++) spec[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  // sum_n x^2 w^2 = (1/N) sum_k |X_k|^2, so mean square ~ sum_k |X_k|^2 / (N sum w^2); one-sided spectrum doubles 0 < k < N/2
  const scale = 1 / (fftSize * wsum * frames);
  const bands = fractionalOctaveBands(fraction, fmin, fmax).map((b) => ({ ...b, power: 0, bins: 0 }));
  const df = sampleRate / fftSize;
  let j = 0;
  for (let k = 1; k <= half && j < bands.length; k++) {
    const f = k * df;
    while (j < bands.length && f >= bands[j].upper) j++;
    if (j >= bands.length) break;
    if (f < bands[j].lower) continue;
    bands[j].power += spec[k] * scale * (k === half ? 1 : 2) * analyticWeightingPower(weighting, f);
    bands[j].bins++;
  }
  return bands;
}

/** Energy shares p_i = E_i / sum E of a set of band powers (all 0 when the total is 0). Use A-weighted powers for LAeq advice. */
export function energyShares(powers: ArrayLike<number> | readonly { power: number }[]): number[] {
  const p = Array.from(powers as ArrayLike<number | { power: number }>, (v) => (typeof v === 'number' ? v : v.power));
  const total = p.reduce((s, v) => s + v, 0);
  return total > 0 ? p.map((v) => v / total) : p.map(() => 0);
}

/**
 * Band levels from one FFT magnitude spectrum in dB per bin (as a browser AnalyserNode gives it: getFloatFrequencyData), for a
 * live RTA. Each bin's power (10^(dB/10)) is added to the fractional-octave band that holds its frequency; returns the band
 * level in dB (-Infinity when no bin fell in the band). Same rectangular band edges and limits as bandPowers.
 */
export function bandsFromSpectrum(dbPerBin: ArrayLike<number>, sampleRate: number, fftSize: number, fraction: BandFraction = 3, fmin = 25, fmax = 16000): (Band & { db: number; bins: number })[] {
  const bands = fractionalOctaveBands(fraction, fmin, Math.min(fmax, sampleRate / 2)).map((b) => ({ ...b, power: 0, bins: 0 }));
  const df = sampleRate / fftSize;
  let j = 0;
  for (let k = 1; k < dbPerBin.length && j < bands.length; k++) {
    const f = k * df;
    while (j < bands.length && f >= bands[j].upper) j++;
    if (j >= bands.length) break;
    if (f < bands[j].lower) continue;
    const d = dbPerBin[k];
    if (Number.isFinite(d)) bands[j].power += 10 ** (d / 10);
    bands[j].bins++;
  }
  return bands.map(({ power, ...b }) => ({ ...b, db: power > 0 ? 10 * Math.log10(power) : -Infinity }));
}

/** A band read from a spectrum, with how many FFT bins fell in it and whether that is enough to trust it. */
export interface RtaBand extends Band { db: number; bins: number; reliable: boolean }

/**
 * Third-octave RTA from two spectra of the same signal: a long FFT for the low bands and a short one above `splitHz`.
 * One FFT cannot serve both: at 48 kHz an 8192-point FFT has 5.9 Hz bins, so the 25 Hz band (5.8 Hz wide) holds one bin and the
 * 20 Hz band none; a 32768-point FFT gives the lows 4-10 bins but reacts in 0.7 s. A band with fewer than `minBins` bins is
 * marked unreliable (show it greyed). Each spectrum is dB per bin (AnalyserNode.getFloatFrequencyData).
 */
export function rtaBands(short: { db: ArrayLike<number>; fftSize: number }, long: { db: ArrayLike<number>; fftSize: number } | null, sampleRate: number, opts: { splitHz?: number; fmin?: number; fmax?: number; minBins?: number } = {}): RtaBand[] {
  const { splitHz = 200, fmin = 20, fmax = 16000, minBins = 2 } = opts;
  const hi = bandsFromSpectrum(short.db, sampleRate, short.fftSize, 3, fmin, fmax);
  const lo = long ? bandsFromSpectrum(long.db, sampleRate, long.fftSize, 3, fmin, fmax) : null;
  return hi.map((b, i) => {
    const src = lo && b.upper <= splitHz ? lo[i] : b;
    return { ...src, reliable: src.bins >= minBins };
  });
}
