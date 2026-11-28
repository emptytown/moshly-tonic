/** Log-frequency spectrogram for display, in plain TypeScript. Computed lazily and in small slices so the page stays responsive. */
import { FFT } from './fft';
import { hann } from './window';

export interface Spectrogram {
  cols: number;
  bands: number;
  /** Seconds between two columns. */
  hopSeconds: number;
  /** cols x bands, column-major, 0..255 (louder = higher). Band 0 is the lowest frequency. */
  data: Uint8ClampedArray;
}
export interface SpectrogramOptions { bands: number; fftSize: number; maxCols: number; minHz: number; maxHz: number; sliceColumns: number }
export const DEFAULT_SPECTROGRAM: SpectrogramOptions = { bands: 64, fftSize: 2048, maxCols: 2400, minHz: 40, maxHz: 16000, sliceColumns: 120 };

/** FFT bin ranges for `bands` log-spaced bands between minHz and maxHz. Every band has at least one bin. */
export function bandBins(bands: number, fftSize: number, sr: number, minHz: number, maxHz: number): [number, number][] {
  const hz = (i: number) => minHz * (Math.min(maxHz, sr / 2) / minHz) ** (i / bands);
  const out: [number, number][] = [];
  let prev = Math.max(1, Math.floor((hz(0) * fftSize) / sr));
  for (let b = 0; b < bands; b++) {
    const lo = prev, hi = Math.max(lo + 1, Math.round((hz(b + 1) * fftSize) / sr));
    out.push([lo, Math.min(hi, fftSize / 2)]); prev = Math.min(hi, fftSize / 2 - 1);
  }
  return out;
}

export async function computeSpectrogram(data: Float32Array, sr: number, opts: Partial<SpectrogramOptions> = {}, onProgress: (f: number) => void = () => {}, shouldCancel: () => boolean = () => false): Promise<Spectrogram | null> {
  const o = { ...DEFAULT_SPECTROGRAM, ...opts }, N = o.fftSize;
  const span = Math.max(1, data.length - N);
  const hop = Math.max(512, Math.ceil(span / (o.maxCols - 1)));
  const cols = Math.max(1, Math.floor(span / hop) + 1);
  const fft = new FFT(N), win = hann(N), mag = new Float32Array(N / 2 + 1), frame = new Float32Array(N);
  const bins = bandBins(o.bands, N, sr, o.minHz, o.maxHz);
  const db = new Float32Array(cols * o.bands);
  for (let c0 = 0; c0 < cols; c0 += o.sliceColumns) {
    if (shouldCancel()) return null;
    for (let c = c0; c < Math.min(cols, c0 + o.sliceColumns); c++) {
      const off = c * hop;
      if (off + N <= data.length) frame.set(data.subarray(off, off + N)); else { frame.fill(0); frame.set(data.subarray(off)); }
      fft.magnitude(frame, win, mag);
      for (let b = 0; b < o.bands; b++) {
        let p = 0; const [lo, hi] = bins[b];
        for (let k = lo; k < hi; k++) p += mag[k] * mag[k];
        db[c * o.bands + b] = 10 * Math.log10(p / (hi - lo) + 1e-12);
      }
    }
    onProgress(Math.min(1, (c0 + o.sliceColumns) / cols));
    await new Promise<void>((r) => setTimeout(r, 0));
  }
  // Map dB to 0..255 between the 5th and 99.5th percentile so quiet and loud files both use the full colour range.
  const sorted = Float32Array.from(db).sort();
  const lo = sorted[Math.floor(sorted.length * 0.05)], hi = Math.max(lo + 1, sorted[Math.floor(sorted.length * 0.995)]);
  const out = new Uint8ClampedArray(db.length);
  for (let i = 0; i < db.length; i++) out[i] = 255 * Math.min(1, Math.max(0, (db[i] - lo) / (hi - lo))) ** 1.4;
  return { cols, bands: o.bands, hopSeconds: hop / sr, data: out };
}

/** RGBA image of the spectrogram, cols wide and `bands` tall, lowest frequency at the bottom. Dark, then violet, magenta, cyan-white. */
export function spectrogramPixels(s: Spectrogram): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(s.cols * s.bands * 4);
  const stops: [number, number[]][] = [[0, [14, 15, 26]], [0.45, [74, 70, 153]], [0.7, [192, 38, 211]], [0.9, [0, 229, 255]], [1, [235, 250, 255]]];
  const colour = (v: number) => { for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i], u = (v - a) / (b - a); return ca.map((x, k) => x + (cb[k] - x) * u); } return stops[stops.length - 1][1]; };
  for (let c = 0; c < s.cols; c++) for (let b = 0; b < s.bands; b++) {
    const v = s.data[c * s.bands + b] / 255, [r, g, bl] = colour(v), o = ((s.bands - 1 - b) * s.cols + c) * 4;
    px[o] = r; px[o + 1] = g; px[o + 2] = bl; px[o + 3] = 255 * Math.min(1, v * 1.25);
  }
  return px;
}
