/**
 * Pitch tracker of the Tonic engine (used by Hz), on essentia.js WASM.
 *
 * 1. Coarse f0: essentia PitchYinFFT on the newest 4096 samples (8192 for low or unsure notes). Fast and octave-safe.
 * 2. Octave check: if the odd harmonics of the coarse f0 are missing, the real fundamental is one octave up.
 * 3. Fine f0 (our own code): a Hann window long enough for ~12 periods (4096 to 16384 samples), zero-padded FFT through
 *    the engine, log-parabolic peak interpolation on the first five harmonics, weighted towards the low ones so string
 *    inharmonicity barely pulls the result. Measured error on synthetic strings: under 0.5 cent from 31 Hz to 2 kHz.
 *
 * Also returns the three ingredients of "source quality": periodicity, harmonicity and input level (0..1, no units shown).
 */
import { dispose, type EssentiaLike } from './types';

export const RING_SIZE = 16384;
export const MIN_HZ = 27; // a little under B0 (30.87 Hz), the lowest string of a 5- or 6-string bass
export const MAX_HZ = 4200; // C8
const COARSE = 4096;
const SILENCE_RMS = 0.0012;
const HARMONICS = 5;

export interface RawFrame {
  /** True when a pitch was found. */
  voiced: boolean;
  hz: number;
  /** Engine confidence that the frame is periodic, 0..1. */
  periodicity: number;
  /** Share of spectral energy that sits on the harmonics of hz, 0..1. */
  harmonicity: number;
  /** Input level mapped to 0..1 (0 = silence, 1 = comfortably loud). */
  level: number;
  /** Samples at or near full scale in this frame. */
  clipped: boolean;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class PitchEngine {
  private hann = new Map<number, Float32Array>();
  private padded = new Map<number, Float32Array>();

  constructor(private E: EssentiaLike, readonly sampleRate: number) {}

  /** Analyse the newest samples of `ring` (length RING_SIZE, oldest first). */
  analyse(ring: Float32Array): RawFrame {
    const recent = ring.subarray(ring.length - COARSE);
    let sum = 0, peak = 0;
    for (let i = 0; i < recent.length; i++) { const x = recent[i]; sum += x * x; const a = x < 0 ? -x : x; if (a > peak) peak = a; }
    const rms = Math.sqrt(sum / recent.length);
    const level = clamp01(Math.sqrt(Math.max(0, rms - SILENCE_RMS) / 0.04));
    const clipped = peak > 0.985;
    const none: RawFrame = { voiced: false, hz: 0, periodicity: 0, harmonicity: 0, level, clipped };
    if (rms < SILENCE_RMS) return none;

    let c = this.coarse(ring, COARSE);
    if (c.hz > 0 && (c.hz < 90 || c.conf < 0.6)) {
      const long = this.coarse(ring, 8192);
      if (long.hz > 0 && (long.conf >= c.conf || c.hz < 90)) c = long;
    }
    if (!(c.hz >= MIN_HZ && c.hz <= MAX_HZ) || c.conf < 0.3) return { ...none, periodicity: clamp01(c.conf) };

    const spec = this.spectrum(ring, c.hz);
    let f0 = c.hz;
    if (this.missingOdd(spec, f0) && f0 * 2 <= MAX_HZ) f0 *= 2;
    const fine = refineF0(spec.mag, spec.binHz, f0);
    return { voiced: true, hz: fine.hz, periodicity: clamp01(c.conf), harmonicity: fine.harmonicity, level, clipped };
  }

  private coarse(ring: Float32Array, size: number): { hz: number; conf: number } {
    const E = this.E;
    const v = E.arrayToVector(ring.subarray(ring.length - size));
    const w = E.Windowing(v, true, size, 'hann');
    const s = E.Spectrum(w.frame, size);
    const r = E.PitchYinFFT(s.spectrum, size, true, MAX_HZ, MIN_HZ, this.sampleRate, 1);
    const out = { hz: r.pitch as number, conf: r.pitchConfidence as number };
    dispose(v, w.frame, s.spectrum);
    return out;
  }

  /** Magnitude spectrum of a Hann window covering about 12 periods of f0, zero-padded for finer bins. */
  private spectrum(ring: Float32Array, f0: number): { mag: Float32Array; binHz: number } {
    let len = 4096;
    while (len < RING_SIZE && len < (12 * this.sampleRate) / f0) len *= 2;
    const size = Math.max(len * 2, 16384);
    const win = this.window(len);
    let buf = this.padded.get(size);
    if (!buf) { buf = new Float32Array(size); this.padded.set(size, buf); }
    buf.fill(0);
    const src = ring.subarray(ring.length - len);
    for (let i = 0; i < len; i++) buf[i] = src[i] * win[i];
    const v = this.E.arrayToVector(buf);
    const s = this.E.Spectrum(v, size);
    const mag = this.E.vectorToArray(s.spectrum);
    dispose(v, s.spectrum);
    return { mag, binHz: this.sampleRate / size };
  }

  private window(n: number): Float32Array {
    let w = this.hann.get(n);
    if (!w) { w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)); this.hann.set(n, w); }
    return w;
  }

  private missingOdd(spec: { mag: Float32Array; binHz: number }, f0: number): boolean {
    let odd = 0, even = 0;
    for (let k = 1; k <= 8; k++) {
      const e = bandEnergy(spec.mag, spec.binHz, k * f0, 0.03);
      if (k % 2) odd += e; else even += e;
    }
    return even > 0 && odd < 0.04 * even;
  }
}

function bandEnergy(mag: Float32Array, binHz: number, f: number, rel: number): number {
  const lo = Math.max(1, Math.floor((f * (1 - rel)) / binHz)), hi = Math.min(mag.length - 1, Math.ceil((f * (1 + rel)) / binHz));
  let e = 0;
  for (let j = lo; j <= hi; j++) e += mag[j] * mag[j];
  return e;
}

/** Fine f0 from the first harmonics of a magnitude spectrum. Pure function, unit-tested. */
export function refineF0(mag: Float32Array, binHz: number, f0: number): { hz: number; harmonicity: number } {
  let num = 0, den = 0, maxM = 0;
  const peaks: { f: number; m: number; k: number }[] = [];
  for (let k = 1; k <= HARMONICS; k++) {
    const target = k * f0;
    const c = Math.round(target / binHz);
    const r = Math.max(2, Math.round((0.03 * target) / binHz));
    let b = -1, m = 0;
    for (let j = c - r; j <= c + r; j++) if (j > 1 && j < mag.length - 1 && mag[j] > m) { m = mag[j]; b = j; }
    if (b < 0 || mag[b - 1] > m || mag[b + 1] > m) continue;
    const a = Math.log(mag[b - 1] + 1e-12), p = Math.log(m + 1e-12), z = Math.log(mag[b + 1] + 1e-12);
    const den2 = a - 2 * p + z;
    const d = den2 < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - z)) / den2)) : 0;
    peaks.push({ f: (b + d) * binHz, m, k });
    if (m > maxM) maxM = m;
  }
  for (const p of peaks) {
    if (p.m < 0.02 * maxM) continue;
    const w = p.m / (p.k * p.k);
    num += (w * p.f) / p.k; den += w;
  }
  const hz = den > 0 ? num / den : f0;

  // Harmonicity: energy within ±3 % of the first ten harmonics over all energy between MIN_HZ and 10.5 × f0.
  const top = Math.min(mag.length - 1, Math.ceil((10.5 * hz) / binHz));
  let total = 0, onHarm = 0;
  for (let j = Math.floor(MIN_HZ / binHz); j <= top; j++) total += mag[j] * mag[j];
  for (let k = 1; k <= 10 && k * hz < top * binHz; k++) onHarm += bandEnergy(mag, binHz, k * hz, 0.03);
  return { hz, harmonicity: total > 0 ? clamp01(onHarm / total) : 0 };
}
