/**
 * The slice of the essentia.js API that Moshly apps use (Tonic and Hz). Injected so the same code runs in a Worker
 * and in Node tests. Add a method here before any app calls it.
 */
export interface EssentiaLike {
  version: string;
  arrayToVector(a: Float32Array): any;
  vectorToArray(v: any): Float32Array;
  Windowing(frame: any, normalized?: boolean, size?: number, type?: string): any;
  Spectrum(frame: any, size?: number): any;
  SpectralPeaks(spectrum: any, magnitudeThreshold?: number, maxFrequency?: number, maxPeaks?: number, minFrequency?: number, orderBy?: string, sampleRate?: number): any;
  HPCP(frequencies: any, magnitudes: any, bandPreset?: boolean, bandSplitFrequency?: number, harmonics?: number, maxFrequency?: number, maxShifted?: boolean, minFrequency?: number, nonLinear?: boolean, normalized?: string, referenceFrequency?: number, sampleRate?: number, size?: number): any;
  RhythmExtractor2013(signal: any, maxTempo?: number, method?: string, minTempo?: number): any;
  LoudnessEBUR128(left: any, right: any, hopSize?: number, sampleRate?: number, startAtZero?: boolean): any;
  PitchYinFFT(spectrum: any, frameSize?: number, interpolate?: boolean, maxFrequency?: number, minFrequency?: number, sampleRate?: number, tolerance?: number): any;
}

/** Disposes Emscripten vectors or result bags; essentia.js leaks WASM memory otherwise. */
export const dispose = (...xs: any[]) => { for (const x of xs) { try { x?.delete?.(); } catch { /* already freed */ } } };
