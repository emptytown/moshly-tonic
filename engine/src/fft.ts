/**
 * Complex radix-2 FFT of the Tonic engine, in double precision.
 *
 * essentia.js 0.1.3 only exposes magnitude spectra (Spectrum, PowerSpectrum): no complex FFT, no IFFT and no polar/cartesian
 * conversion, so it cannot return phase. Measurement (transfer function, coherence, impulse response, delay) needs phase,
 * hence this small, exact and unit-tested transform. It is pure TypeScript: it runs in a Worker, an AudioWorklet or Node.
 *
 * Convention: forward X[k] = Σ x[n]·e^(−j2πkn/N); inverse divides by N, so inverse(forward(x)) = x.
 */
export class FFT {
  readonly size: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;

  constructor(size: number) {
    if (!(size >= 2 && (size & (size - 1)) === 0)) throw new RangeError(`FFT size must be a power of two ≥ 2, got ${size}`);
    this.size = size;
    const half = size >> 1;
    this.cos = new Float64Array(half);
    this.sin = new Float64Array(half);
    for (let k = 0; k < half; k++) { this.cos[k] = Math.cos((2 * Math.PI * k) / size); this.sin[k] = Math.sin((2 * Math.PI * k) / size); }
    const bits = Math.round(Math.log2(size));
    this.rev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  /** In-place forward transform. */
  forward(re: Float64Array, im: Float64Array): void { this.run(re, im, -1); }

  /** In-place inverse transform, scaled by 1/N. */
  inverse(re: Float64Array, im: Float64Array): void {
    this.run(re, im, 1);
    const s = 1 / this.size;
    for (let i = 0; i < this.size; i++) { re[i] *= s; im[i] *= s; }
  }

  private run(re: Float64Array, im: Float64Array, sign: 1 | -1): void {
    const n = this.size;
    if (re.length !== n || im.length !== n) throw new RangeError(`FFT buffers must have length ${n}`);
    const rev = this.rev, cos = this.cos, sin = this.sin;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let j = 0; j < half; j++) {
          const k = j * step, wr = cos[k], wi = sign * sin[k];
          const a = i + j, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }
}

const cache = new Map<number, FFT>();
/** Shared FFT instance per size (twiddles and bit-reversal tables are built once). */
export function fftOf(size: number): FFT {
  let f = cache.get(size);
  if (!f) { f = new FFT(size); cache.set(size, f); }
  return f;
}

/** Smallest power of two ≥ n. */
export const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/** Periodic Hann window (the correct one for averaged spectral analysis). */
export function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}
