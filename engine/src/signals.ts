/**
 * Test signals of the Tonic engine. Deterministic (seeded), so a measurement or a test can be reproduced sample for sample.
 * Pink noise is the usual excitation for transfer-function measurement: equal energy per octave, like music.
 */

/** xorshift32 PRNG, uniform in [−1, 1). */
export class WhiteNoise {
  private s: number;
  constructor(seed = 0x9e3779b9) { this.s = seed >>> 0 || 1; }
  next(): number {
    let x = this.s;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.s = x;
    return x / 2147483648 - 1;
  }
  fill(out: Float32Array | Float64Array, gain = 1): void { for (let i = 0; i < out.length; i++) out[i] = gain * this.next(); }
}

/**
 * Pink noise (−3 dB/octave) by Paul Kellet's refined filter: within ±0.05 dB of 1/f above ~9 Hz at 44.1 kHz.
 * Scaled so its RMS is about 0.18 (−15 dBFS RMS, peaks rarely beyond −3 dBFS) before `gain`.
 */
export class PinkNoise {
  private white: WhiteNoise;
  private b = new Float64Array(7);
  constructor(seed?: number) { this.white = new WhiteNoise(seed); }
  next(): number {
    const w = this.white.next(), b = this.b;
    b[0] = 0.99886 * b[0] + w * 0.0555179;
    b[1] = 0.99332 * b[1] + w * 0.0750759;
    b[2] = 0.969 * b[2] + w * 0.153852;
    b[3] = 0.8665 * b[3] + w * 0.3104856;
    b[4] = 0.55 * b[4] + w * 0.5329522;
    b[5] = -0.7616 * b[5] - w * 0.016898;
    const out = b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362;
    b[6] = w * 0.115926;
    return out * 0.11;
  }
  fill(out: Float32Array | Float64Array, gain = 1): void { for (let i = 0; i < out.length; i++) out[i] = gain * this.next(); }
}
