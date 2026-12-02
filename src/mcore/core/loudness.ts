/**
 * Integrated loudness per ITU-R BS.1770-4 / EBU R128, in plain TypeScript.
 * K-weighting (a high shelf, then a high pass), 400 ms blocks with 75 % overlap, absolute gate at -70 LUFS and
 * relative gate 10 LU below the gated mean. Channel weights are 1 for left and right.
 */
interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** The two K-weighting filters for any sample rate (parameters from BS.1770-4). */
export function kWeighting(sr: number): [Biquad, Biquad] {
  // Stage 1: high shelf, +4 dB above ~1.7 kHz
  const f1 = 1681.974450955533, G = 3.999843853973347, Q1 = 0.7071752369554196;
  let K = Math.tan((Math.PI * f1) / sr);
  const Vh = 10 ** (G / 20), Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q1 + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q1 + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q1 + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q1 + K * K) / a0,
  };
  // Stage 2: high pass ("RLB"), ~38 Hz
  const f2 = 38.13547087602444, Q2 = 0.5003270373238773;
  K = Math.tan((Math.PI * f2) / sr);
  a0 = 1 + K / Q2 + K * K;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q2 + K * K) / a0 };
  return [shelf, hp];
}

/** Sum of squares of the K-weighted signal in consecutive segments of `seg` samples. */
function segmentEnergies(x: ArrayLike<number>, filters: [Biquad, Biquad], seg: number): Float64Array {
  const count = Math.floor(x.length / seg);
  const out = new Float64Array(count);
  const [s, h] = filters;
  let s1x1 = 0, s1x2 = 0, s1y1 = 0, s1y2 = 0, s2x1 = 0, s2x2 = 0, s2y1 = 0, s2y2 = 0;
  const n = count * seg;
  let acc = 0, idx = 0, c = 0;
  for (let i = 0; i < n; i++) {
    const v = x[i];
    const y = s.b0 * v + s.b1 * s1x1 + s.b2 * s1x2 - s.a1 * s1y1 - s.a2 * s1y2;
    s1x2 = s1x1; s1x1 = v; s1y2 = s1y1; s1y1 = y;
    const z = h.b0 * y + h.b1 * s2x1 + h.b2 * s2x2 - h.a1 * s2y1 - h.a2 * s2y2;
    s2x2 = s2x1; s2x1 = y; s2y2 = s2y1; s2y1 = z;
    acc += z * z;
    if (++c === seg) { out[idx++] = acc; acc = 0; c = 0; }
  }
  return out;
}

/** Integrated loudness in LUFS, or null when the signal is shorter than one 400 ms block or entirely below the gate. */
export function integratedLoudness(left: ArrayLike<number>, right: ArrayLike<number>, sr: number): number | null {
  const seg = Math.round(sr * 0.1);
  const filters = kWeighting(sr);
  const el = segmentEnergies(left, filters, seg), er = segmentEnergies(right, filters, seg);
  const blocks = el.length - 3;
  if (blocks < 1) return null;
  const power: number[] = [];
  for (let i = 0; i < blocks; i++) {
    const ms = (el[i] + el[i + 1] + el[i + 2] + el[i + 3] + er[i] + er[i + 1] + er[i + 2] + er[i + 3]) / (4 * seg);
    power.push(ms);
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = power.filter((p) => lufs(p) > -70);
  if (!abs.length) return null;
  const relThreshold = lufs(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((p) => lufs(p) > relThreshold);
  return gated.length ? lufs(gated.reduce((a, b) => a + b, 0) / gated.length) : null;
}

const lufsOf = (meanSquare: number) => -0.691 + 10 * Math.log10(meanSquare);

/** EBU R128 loudness profile of a stereo signal (EBU Tech 3341 / 3342). */
export interface LoudnessProfile {
  /** Integrated loudness, LUFS (gated, as integratedLoudness). */
  integrated: number | null;
  /** Highest momentary loudness (400 ms window), LUFS. */
  momentaryMax: number | null;
  /** Highest short-term loudness (3 s window), LUFS. */
  shortTermMax: number | null;
  /** Loudness range LRA, LU: the spread between the 10th and 95th percentile of the gated short-term loudness (Tech 3342). */
  range: number | null;
}

/**
 * Momentary, short-term and range on top of the integrated value, from the same 100 ms K-weighted energies: momentary = 4
 * segments (400 ms), short-term = 30 segments (3 s), both sliding by 100 ms. LRA gates the short-term values at -70 LUFS
 * (absolute) and 20 LU below their power mean (relative), then takes P95 - P10.
 */
export function loudnessProfile(left: ArrayLike<number>, right: ArrayLike<number>, sr: number): LoudnessProfile {
  const seg = Math.round(sr * 0.1), filters = kWeighting(sr);
  const el = segmentEnergies(left, filters, seg), er = segmentEnergies(right, filters, seg);
  const window = (w: number) => {
    const out: number[] = [];
    for (let i = 0; i + w <= el.length; i++) { let s = 0; for (let j = i; j < i + w; j++) s += el[j] + er[j]; out.push(s / (w * seg)); }
    return out;
  };
  const maxL = (xs: number[]) => (xs.length ? lufsOf(Math.max(...xs)) : null);
  const momentary = window(4), short = window(30);
  let range: number | null = null;
  const abs = short.filter((p) => lufsOf(p) > -70);
  if (abs.length) {
    const rel = lufsOf(abs.reduce((a, b) => a + b, 0) / abs.length) - 20;
    const gated = abs.map(lufsOf).filter((l) => l > rel).sort((a, b) => a - b);
    const pct = (q: number) => gated[Math.min(gated.length - 1, Math.max(0, Math.round(q * (gated.length - 1))))];
    if (gated.length >= 2) range = pct(0.95) - pct(0.1);
  }
  return { integrated: integratedLoudness(left, right, sr), momentaryMax: maxL(momentary), shortTermMax: maxL(short), range };
}

/**
 * True peak, dBTP (ITU-R BS.1770 Annex 2): the peak of the signal reconstructed between samples, by 4x oversampling with a
 * windowed-sinc interpolator (48 taps, Kaiser-like Blackman window). A sample peak can miss up to ~3 dB of the analogue peak.
 */
export function truePeakDb(x: ArrayLike<number>): number {
  const L = 4, half = 24, taps: Float64Array[] = [];
  for (let p = 0; p < L; p++) {
    const h = new Float64Array(2 * half);
    for (let k = -half; k < half; k++) {
      const t = k - p / L, w = 0.42 + 0.5 * Math.cos((Math.PI * t) / half) + 0.08 * Math.cos((2 * Math.PI * t) / half);
      h[k + half] = (t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * (Math.abs(t) <= half ? w : 0);
    }
    taps.push(h);
  }
  let peak = 0;
  for (let n = 0; n < x.length; n++) {
    const a = Math.abs(x[n]); if (a > peak) peak = a;
    for (let p = 1; p < L; p++) {
      let s = 0; const h = taps[p];
      for (let k = -half + 1; k <= half; k++) { const i = n + k; if (i >= 0 && i < x.length) s += x[i] * h[half - k]; }
      const v = Math.abs(s); if (v > peak) peak = v;
    }
  }
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}
