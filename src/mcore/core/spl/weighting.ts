/**
 * Frequency weightings A, C and Z (IEC 61672-1:2013) as digital filters at any sample rate, plus the analytic magnitudes.
 *
 * Analogue design (public, also in ANSI S1.42 and Rimell, Mansfield & Paddan, Industrial Health 53(1):21-27, 2015):
 *   A(s) = k_A s^4 / ((s + w1)^2 (s + w2) (s + w3) (s + w4)^2)
 *   C(s) = k_C s^2 / ((s + w1)^2 (s + w4)^2)
 * with w_i = 2 pi f_i and f1 = 20.6, f2 = 107.7, f3 = 737.9, f4 = 12194 Hz. Z is flat (no weighting).
 *
 * Digital form: a cascade of first-order sections (one per pole), each mapped with the bilinear transform and its pole
 * frequency pre-warped (w' = 2 fs tan(pi f / fs)), so every corner frequency lands where the analogue one is. The cascade is
 * then normalised to 0 dB at 1 kHz. The bilinear transform squeezes the whole axis into 0..fs/2, so the response falls below
 * the analogue one close to Nyquist (at 44.1 kHz: about -4 dB extra at 16 kHz). A pole at or above Nyquist cannot be
 * pre-warped; it is then mapped without pre-warping (only happens with fs below 24.4 kHz).
 *
 * Written from the published formulas. Not certified: no IEC 61672 Class 1 or Class 2 claim.
 */

export type Weighting = 'A' | 'C' | 'Z';

/** Pole frequencies of the A and C weightings, Hz (IEC 61672-1 analogue design). */
export const WEIGHTING_POLES_HZ = { f1: 20.6, f2: 107.7, f3: 737.9, f4: 12194 } as const;

const { f1, f2, f3, f4 } = WEIGHTING_POLES_HZ;

/** Linear magnitude of the analytic A curve before normalisation (Rimell et al. 2015, eq. for R_A). */
function rA(f: number): number {
  const f2s = f * f;
  return (f4 * f4 * f2s * f2s) / ((f2s + f1 * f1) * Math.sqrt((f2s + f2 * f2) * (f2s + f3 * f3)) * (f2s + f4 * f4));
}
/** Linear magnitude of the analytic C curve before normalisation (R_C). */
function rC(f: number): number {
  const f2s = f * f;
  return (f4 * f4 * f2s) / ((f2s + f1 * f1) * (f2s + f4 * f4));
}
const RA_1K = rA(1000), RC_1K = rC(1000);

/**
 * Analytic (analogue) weighting in dB at frequency f, normalised exactly to 0 dB at 1 kHz. The published forms add +2.00 dB
 * (A) and +0.06 dB (C), which are these normalisations rounded to two decimals.
 */
export function analyticWeightingDb(w: Weighting, f: number): number {
  if (w === 'Z') return 0;
  if (!(f > 0)) return -Infinity;
  return w === 'A' ? 20 * Math.log10(rA(f) / RA_1K) : 20 * Math.log10(rC(f) / RC_1K);
}

/** Analytic weighting as a linear power gain (|H|^2), normalised to 1 at 1 kHz. Handy for weighting FFT bins. */
export function analyticWeightingPower(w: Weighting, f: number): number {
  if (w === 'Z') return 1;
  if (!(f > 0)) return 0;
  const r = w === 'A' ? rA(f) / RA_1K : rC(f) / RC_1K;
  return r * r;
}

/** One first-order section y[n] = b0 x[n] + b1 x[n-1] - a1 y[n-1]. */
interface Section { b0: number; b1: number; a1: number }

function section(kind: 'hp' | 'lp', fc: number, fs: number): Section {
  // s = K (1 - z^-1) / (1 + z^-1), K = 2 fs. With pre-warping the analogue pole is w' = K tan(pi fc / fs), so w'/K = tan(...).
  const t = fc < fs / 2 ? Math.tan((Math.PI * fc) / fs) : (Math.PI * fc) / fs; // no pre-warp for a pole above Nyquist: w/K = pi fc / fs
  const d = 1 + t;
  return kind === 'hp' ? { b0: 1 / d, b1: -1 / d, a1: (t - 1) / d } : { b0: t / d, b1: t / d, a1: (t - 1) / d };
}

function sectionsFor(w: Weighting, fs: number): Section[] {
  if (w === 'Z') return [];
  const hp = (f: number) => section('hp', f, fs), lp = (f: number) => section('lp', f, fs);
  return w === 'A' ? [hp(f1), hp(f1), hp(f2), hp(f3), lp(f4), lp(f4)] : [hp(f1), hp(f1), lp(f4), lp(f4)];
}

function sectionsResponse(secs: Section[], gain: number, f: number, fs: number): number {
  // |H(e^jw)| for the cascade, w = 2 pi f / fs
  const w = (2 * Math.PI * f) / fs, c = Math.cos(w), s = Math.sin(w);
  let mag = gain;
  for (const { b0, b1, a1 } of secs) {
    const nr = b0 + b1 * c, ni = -b1 * s, dr = 1 + a1 * c, di = -a1 * s;
    mag *= Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  return mag;
}

/**
 * A streaming weighting filter. `process` keeps its state between calls, so a live input can be fed block by block and gives
 * the same output as one long call. All arithmetic is Float64.
 */
export class WeightingFilter {
  readonly weighting: Weighting;
  readonly sampleRate: number;
  /** Overall gain that puts the digital response at 0 dB at 1 kHz. */
  readonly gain: number;
  private readonly secs: Section[];
  private readonly x1: Float64Array;
  private readonly y1: Float64Array;

  constructor(weighting: Weighting, sampleRate: number) {
    if (!(sampleRate > 2000) || !Number.isFinite(sampleRate)) throw new RangeError(`sample rate must be above 2 kHz, got ${sampleRate}`);
    this.weighting = weighting;
    this.sampleRate = sampleRate;
    this.secs = sectionsFor(weighting, sampleRate);
    this.gain = 1 / sectionsResponse(this.secs, 1, 1000, sampleRate);
    this.x1 = new Float64Array(this.secs.length);
    this.y1 = new Float64Array(this.secs.length);
  }

  /** Digital magnitude response in dB at frequency f (0 < f < fs/2). */
  responseDb(f: number): number {
    return 20 * Math.log10(sectionsResponse(this.secs, this.gain, f, this.sampleRate));
  }

  /** Filter a block. Writes into `out` when given (may be the same array as `input`), else into a new Float64Array. */
  process(input: ArrayLike<number>, out: Float64Array | Float32Array = new Float64Array(input.length)): Float64Array | Float32Array {
    const { secs, x1, y1, gain } = this;
    const m = secs.length;
    for (let n = 0; n < input.length; n++) {
      let v = input[n] * gain;
      for (let i = 0; i < m; i++) {
        const sct = secs[i];
        const y = sct.b0 * v + sct.b1 * x1[i] - sct.a1 * y1[i];
        x1[i] = v; y1[i] = y; v = y;
      }
      out[n] = v;
    }
    return out;
  }

  /** Clear the filter memory. */
  reset(): void { this.x1.fill(0); this.y1.fill(0); }
}

/** One-shot: weight a whole signal (fresh filter state). */
export function applyWeighting(w: Weighting, samples: ArrayLike<number>, sampleRate: number): Float64Array {
  return new WeightingFilter(w, sampleRate).process(samples) as Float64Array;
}
