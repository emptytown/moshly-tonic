/** Iterative radix-2 FFT in plain TypeScript (no WASM, no dependencies). Sizes must be powers of two. */
export class FFT {
  readonly n: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;
  private re: Float64Array;
  private im: Float64Array;

  constructor(n: number) {
    if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two, got ${n}`);
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  /** In-place forward transform X[k] = sum x[t] e^{-2 pi i k t / n}. */
  transform(re: Float64Array, im: Float64Array): void {
    const { n, rev, cos, sin } = this;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const tr = re[b] * cos[k] + im[b] * sin[k];
          const ti = im[b] * cos[k] - re[b] * sin[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }

  /** In-place inverse transform x[t] = (1/n) sum X[k] e^{+2 pi i k t / n} (conjugate, forward, conjugate, scale). */
  inverse(re: Float64Array, im: Float64Array): void {
    const { n } = this;
    for (let i = 0; i < n; i++) im[i] = -im[i];
    this.transform(re, im);
    const s = 1 / n;
    for (let i = 0; i < n; i++) { re[i] *= s; im[i] = -im[i] * s; }
  }

  /** Magnitude spectrum (n/2 + 1 bins) of one real frame, multiplied by `window`. `out` must have n/2 + 1 entries. */
  magnitude(frame: ArrayLike<number>, window: ArrayLike<number>, out: Float32Array | Float64Array): void {
    const { n, re, im } = this;
    for (let i = 0; i < n; i++) { re[i] = (frame[i] ?? 0) * window[i]; im[i] = 0; }
    this.transform(re, im);
    for (let k = 0; k <= n / 2; k++) out[k] = Math.hypot(re[k], im[k]);
  }
}
