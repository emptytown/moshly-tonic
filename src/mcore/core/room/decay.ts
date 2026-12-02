/**
 * Room parameters from an impulse response (ISO 3382-1:2009): backward (Schroeder) integration of the squared IR, with the
 * noise tail handled by Lundeby's method (Lundeby et al., Acta Acustica 1995): find where the decay meets the noise floor,
 * integrate only up to there and add the energy the fitted decay would have had beyond it.
 *
 *   EDT   decay 0 to -10 dB, x6             (perceived reverberance)
 *   T20   decay -5 to -25 dB, x3            (needs ~35 dB of decay above the noise)
 *   T30   decay -5 to -35 dB, x2            (needs ~45 dB)
 *   C50   10 lg(E 0-50 ms / E 50 ms-)       (speech clarity)
 *   C80   10 lg(E 0-80 ms / E 80 ms-)       (music clarity)
 *   D50   E 0-50 ms / E total               (definition, 0..1)
 *   Ts    centre time, ms                   (sum t p^2 / sum p^2)
 *
 * A decay time is null when the response does not hold enough range above its noise floor to fit it (ISO: the evaluation range
 * must end at least 10 dB above the noise). Octave bands use a zero-phase (forward-backward) band-pass, which keeps short decays
 * from being lengthened by the filter's own ringing; even so a band cannot measure much below T = 16 / (bandwidth x ...)
 * (Jacobsen 1987), roughly 0.25 s at 125 Hz.
 */
const LOG = (x: number) => 10 * Math.log10(Math.max(x, 1e-30));

export interface DecayResult {
  /** Schroeder decay curve, dB (0 at the onset), one value per sample from the onset. */
  curve: Float64Array;
  /** Where the decay meets the noise floor, s from the onset (Lundeby); the curve is meaningless after it. */
  truncation: number;
  /** Noise floor relative to the peak of the squared IR, dB. */
  noiseDb: number;
  /** Decay range available above the noise floor, dB (the fitted decay at the onset minus the noise). */
  rangeDb: number;
}

export interface RoomParameters {
  edt: number | null; t20: number | null; t30: number | null;
  c50: number; c80: number; d50: number; ts: number;
  /** Decay range above the noise, dB (higher = more trustworthy T20/T30). */
  rangeDb: number;
}

/** First sample where the squared IR comes within 20 dB of its maximum (ISO 3382-1 A.3.4). */
export function onsetOf(ir: ArrayLike<number>): number {
  let max = 0; for (let i = 0; i < ir.length; i++) max = Math.max(max, ir[i] * ir[i]);
  for (let i = 0; i < ir.length; i++) if (ir[i] * ir[i] >= max / 100) return i;
  return 0;
}

/** Least-squares line through (x, y). */
function fit(x: number[], y: number[]) {
  const n = x.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1);
  return { slope, intercept: (sy - slope * sx) / n };
}

/** Schroeder decay with Lundeby truncation and compensation. `ir` is taken from its onset. */
export function schroederDecay(irFull: ArrayLike<number>, sr: number): DecayResult {
  const t0 = onsetOf(irFull), n = irFull.length - t0, e = new Float64Array(n);
  for (let i = 0; i < n; i++) e[i] = irFull[t0 + i] ** 2;
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, e[i]);
  // Envelope in 10 ms blocks, dB re peak
  const blocks = (len: number) => {
    const out: { t: number; db: number }[] = [];
    for (let a = 0; a + len <= n; a += len) { let s = 0; for (let i = a; i < a + len; i++) s += e[i]; out.push({ t: (a + len / 2) / sr, db: LOG(s / len / peak) }); }
    return out;
  };
  const meanDb = (from: number) => { let s = 0, c = 0; for (let i = Math.max(0, Math.floor(from)); i < n; i++) { s += e[i]; c++; } return c ? LOG(s / c / peak) : -300; };
  let env = blocks(Math.max(1, Math.round(0.01 * sr)));
  let noise = meanDb(0.9 * n), cross = n / sr, slope = -60, intercept = 0;
  for (let it = 0; it < 5; it++) {
    const pts = env.filter((b) => b.t < cross && b.db > noise + 5 && b.db < -1);
    if (pts.length < 3) break;
    ({ slope, intercept } = fit(pts.map((b) => b.t), pts.map((b) => b.db)));
    if (!(slope < 0)) break;
    const newCross = Math.min(n / sr, (noise - intercept) / slope);
    // noise measured from 10 dB of decay after the crossing (or the last 10 %), blocks 3-10 per 10 dB of decay
    const startNoise = Math.min(0.9 * n, (newCross + 10 / -slope) * sr);
    noise = meanDb(startNoise);
    const len = Math.max(1, Math.round((10 / -slope / 5) * sr));
    env = blocks(len);
    if (Math.abs(newCross - cross) < 0.001) { cross = newCross; break; }
    cross = newCross;
  }
  const end = Math.max(1, Math.min(n, Math.round(cross * sr)));
  // compensation: energy the fitted exponential decay would hold after the truncation point
  const k = (slope / 10) * Math.LN10; // energy decay rate, 1/s (negative)
  const tail = slope < 0 ? (peak * 10 ** ((intercept + slope * cross) / 10) * sr) / -k : 0;
  const curve = new Float64Array(end);
  let acc = tail; for (let i = end - 1; i >= 0; i--) { acc += e[i]; curve[i] = acc; }
  const total = curve[0];
  for (let i = 0; i < end; i++) curve[i] = LOG(curve[i] / total);
  return { curve, truncation: cross, noiseDb: noise, rangeDb: Math.min(0, intercept) - noise };
}

/** Decay time from the Schroeder curve between `hi` and `lo` dB, extrapolated to 60 dB; null if the curve does not reach `lo` with 10 dB to spare. */
function decayTime(r: DecayResult, sr: number, hi: number, lo: number): number | null {
  if (r.rangeDb < -lo + 10) return null;
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < r.curve.length; i++) { const v = r.curve[i]; if (v <= hi && v >= lo) { x.push(i / sr); y.push(v); } else if (v < lo) break; }
  if (x.length < 3) return null;
  const { slope } = fit(x, y);
  return slope < 0 ? -60 / slope : null;
}

/** ISO 3382-1 parameters of a broadband (or already band-filtered) impulse response. */
export function roomParameters(ir: ArrayLike<number>, sr: number): RoomParameters {
  const d = schroederDecay(ir, sr), t0 = onsetOf(ir);
  const end = t0 + d.curve.length;
  let e50 = 0, e80 = 0, et = 0, tw = 0;
  for (let i = t0; i < end; i++) {
    const p = ir[i] ** 2, t = (i - t0) / sr;
    et += p; tw += t * p; if (t < 0.05) e50 += p; if (t < 0.08) e80 += p;
  }
  return {
    edt: decayTime(d, sr, 0, -10),
    t20: decayTime(d, sr, -5, -25), t30: decayTime(d, sr, -5, -35),
    c50: LOG(e50 / Math.max(et - e50, 1e-30)), c80: LOG(e80 / Math.max(et - e80, 1e-30)),
    d50: et > 0 ? e50 / et : 0, ts: et > 0 ? (1000 * tw) / et : 0, rangeDb: d.rangeDb,
  };
}

/** Octave band-pass, applied forward then backward (zero phase): two RBJ band-pass biquads (Q = sqrt 2), so 8th order overall. */
export function octaveBandpass(x: ArrayLike<number>, sr: number, centre: number): Float64Array {
  const w = (2 * Math.PI * centre) / sr, q = Math.SQRT2, al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b0 = al / a0, b2 = -al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
  const pass = (v: Float64Array) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < v.length; i++) { const xi = v[i], y = b0 * xi + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = xi; y2 = y1; y1 = y; v[i] = y; } };
  const v = Float64Array.from(x as ArrayLike<number>);
  pass(v); pass(v); v.reverse(); pass(v); pass(v); v.reverse();
  return v;
}

export const ISO3382_OCTAVES = [125, 250, 500, 1000, 2000, 4000] as const;

/** Parameters per octave band (125 Hz - 4 kHz), plus the mid-frequency averages ISO 3382 quotes (500 and 1000 Hz). */
export function roomParametersByOctave(ir: ArrayLike<number>, sr: number, centres: readonly number[] = ISO3382_OCTAVES) {
  const bands = centres.filter((c) => c * Math.SQRT2 < sr / 2).map((hz) => ({ hz, ...roomParameters(octaveBandpass(ir, sr, hz), sr) }));
  const mid = bands.filter((b) => b.hz === 500 || b.hz === 1000);
  const avg = (k: 'edt' | 't20' | 't30') => (mid.length === 2 && mid.every((b) => b[k] != null) ? (mid[0][k]! + mid[1][k]!) / 2 : null);
  return { bands, mid: { edt: avg('edt'), t20: avg('t20'), t30: avg('t30') } };
}
