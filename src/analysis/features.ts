import { HOP_SIZE, FRAME_SIZE } from './constants';
import { PeakFrame, estimateTuningCents, tunedC4, C4_HZ } from './chroma';
import type { EssentiaLike } from './pipeline';

const dispose = (...xs: any[]) => { for (const x of xs) { try { x?.delete?.(); } catch { /* already freed */ } } };
const toArray = (E: EssentiaLike, v: any): Float32Array => { try { return v.size() ? E.vectorToArray(v) : new Float32Array(0); } catch { return new Float32Array(0); } };

export interface ChromaFeatures {
  frameSeconds: number;
  /** RMS per frame. */
  energy: number[];
  /** 12-bin chroma per frame, tuned to the recording (bin 0 = C). */
  chroma: Float32Array[];
  /** 12-bin chroma of the low register only (< BASS_MAX_HZ): where the roots of the chords live. */
  bass: Float32Array[];
  tuningCents: number;
  centroidHz: number;
}

export interface ExtractOptions {
  /** Essentia HPCP `harmonics`: how many sub-harmonics each peak also votes for (0 = off). Default DEFAULT_HARMONICS. */
  harmonics?: number;
  /** Set false to skip the tuning correction (used by the lab to measure what it brings). */
  tune?: boolean;
  bassMaxHz?: number;
}
export const BASS_MAX_HZ = 250;
/** HPCP sub-harmonic voting; 2 was the best of 0, 2, 3, 5 in scripts/eval/lab.ts. */
export const DEFAULT_HARMONICS = 2;

/**
 * Spectrum -> peaks -> (tuning estimate) -> HPCP, for the whole signal. Two passes: the first stores each frame's peaks and
 * estimates the tuning offset; the second turns the peaks into chroma against a reference frequency shifted by that offset.
 */
export function extractChromaFeatures(E: EssentiaLike, mono: Float32Array, sr: number, progress: (f: number) => void = () => {}, opts: ExtractOptions = {}): ChromaFeatures {
  const harmonics = opts.harmonics ?? DEFAULT_HARMONICS, bassMax = opts.bassMaxHz ?? BASS_MAX_HZ;
  const bins = FRAME_SIZE / 2 + 1;
  const n = mono.length;
  const frames = Math.max(1, Math.floor((n - FRAME_SIZE) / HOP_SIZE) + 1);
  const frame = new Float32Array(FRAME_SIZE);
  const energy: number[] = [], peaks: (PeakFrame | null)[] = [];
  let centroidNum = 0, centroidDen = 0;

  for (let f = 0; f < frames; f++) {
    const off = f * HOP_SIZE;
    if (off + FRAME_SIZE <= n) frame.set(mono.subarray(off, off + FRAME_SIZE));
    else { frame.fill(0); frame.set(mono.subarray(off)); }
    let e = 0;
    for (let i = 0; i < FRAME_SIZE; i++) e += frame[i] * frame[i];
    const rms = Math.sqrt(e / FRAME_SIZE);
    energy.push(rms);
    if (rms < 1e-4) { peaks.push(null); continue; }
    // Free the WASM vectors even if a call throws part way, so a failed analysis does not leave the engine's heap full.
    let v: any, w: any, s: any, p: any;
    try {
      v = E.arrayToVector(frame);
      w = E.Windowing(v, true, FRAME_SIZE, 'blackmanharris62');
      s = E.Spectrum(w.frame);
      const spec = E.vectorToArray(s.spectrum);
      for (let k = 1; k < bins && k < spec.length; k++) { centroidNum += ((k * sr) / FRAME_SIZE) * spec[k] * rms; centroidDen += spec[k] * rms; }
      p = E.SpectralPeaks(s.spectrum, 0.001, 5000, 60, 100, 'magnitude', sr);
      peaks.push({ f: toArray(E, p.frequencies), m: toArray(E, p.magnitudes) });
    } finally { dispose(v, w?.frame, w, s?.spectrum, s, p?.frequencies, p?.magnitudes, p); }
    if (f % 64 === 0) progress((0.7 * f) / frames);
  }

  const tuningCents = opts.tune === false ? 0 : estimateTuningCents(peaks.filter((x): x is PeakFrame => !!x));
  const ref = opts.tune === false ? C4_HZ : tunedC4(tuningCents);
  const chroma: Float32Array[] = [], bass: Float32Array[] = [];
  const hpcp = (fr: Float32Array, mg: Float32Array, band: boolean, maxHz: number, minHz: number): Float32Array => {
    if (!fr.length) return new Float32Array(12);
    let fv: any, mv: any, h: any;
    try {
      fv = E.arrayToVector(fr); mv = E.arrayToVector(mg);
      h = E.HPCP(fv, mv, band, 500, harmonics, maxHz, false, minHz, false, 'unitMax', ref, sr, 12);
      return E.vectorToArray(h.hpcp);
    } finally { dispose(fv, mv, h?.hpcp, h); }
  };
  for (let f = 0; f < frames; f++) {
    const p = peaks[f];
    if (!p || !p.f.length) { chroma.push(new Float32Array(12)); bass.push(new Float32Array(12)); continue; }
    chroma.push(hpcp(p.f, p.m, true, 5000, 100));
    const idx = [...p.f.keys()].filter((i) => p.f[i] <= bassMax);
    bass.push(idx.length ? hpcp(Float32Array.from(idx, (i) => p.f[i]), Float32Array.from(idx, (i) => p.m[i]), false, bassMax + 50, 40) : new Float32Array(12));
    if (f % 64 === 0) progress(0.7 + (0.3 * f) / frames);
  }
  progress(1);
  return { frameSeconds: HOP_SIZE / sr, energy, chroma, bass, tuningCents, centroidHz: centroidDen > 0 ? centroidNum / centroidDen : 0 };
}
