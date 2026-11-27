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
