// A virtual measurement rig for tests: known filters, delays, gains and noise, so every reading has an exact expected value.
import { PinkNoise, WhiteNoise } from '../../engine/src/index';

export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** RBJ cookbook low-pass / high-pass. */
export function biquad(type: 'lp' | 'hp', f: number, q: number, sr: number): Biquad {
  const w = (2 * Math.PI * f) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b1 = type === 'lp' ? 1 - c : -(1 + c), b0 = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2;
  return { b0: b0 / a0, b1: b1 / a0, b2: b0 / a0, a1: (-2 * c) / a0, a2: (1 - al) / a0 };
}

export function filter(x: Float64Array, ...stages: Biquad[]): Float64Array {
  let y = x;
  for (const s of stages) {
    const out = new Float64Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = s.b0 * y[i] + s.b1 * x1 + s.b2 * x2 - s.a1 * y1 - s.a2 * y2;
      x2 = x1; x1 = y[i]; y2 = y1; y1 = v; out[i] = v;
    }
    y = out;
  }
  return y;
}

/** A subwoofer: 4th-order Linkwitz-Riley low-pass at `lp` Hz plus a 2nd-order high-pass at 30 Hz. */
export const sub = (sr: number, lp = 100) => [biquad('hp', 30, Math.SQRT1_2, sr), biquad('lp', lp, Math.SQRT1_2, sr), biquad('lp', lp, Math.SQRT1_2, sr)];

export function delay(x: Float64Array, samples: number, gain = 1): Float64Array {
  const out = new Float64Array(x.length);
  for (let i = samples; i < x.length; i++) out[i] = gain * x[i - samples];
  return out;
}

export function add(...xs: Float64Array[]): Float64Array {
  const out = new Float64Array(xs[0].length);
  for (const x of xs) for (let i = 0; i < out.length; i++) out[i] += x[i];
  return out;
}

export function pink(n: number, seed = 1): Float64Array { const x = new Float64Array(n); new PinkNoise(seed).fill(x); return x; }
export function white(n: number, gain: number, seed = 7): Float64Array { const x = new Float64Array(n); new WhiteNoise(seed).fill(x, gain); return x; }
