/**
 * MCore bridge for Hz: the real-time view of a live signal, one block at a time. A tuner (note, Hz, cents from the period of
 * the waveform, so a phone microphone that loses the fundamental still reads E1), the peak and RMS level of the block in dBFS,
 * and a third-octave RTA from the block's spectrum. Pure: the app reads the microphone (e.g. an AnalyserNode) and hands the
 * samples and spectrum here. Only depends on MCore's core.
 */
import { bassBand, DEFAULT_BASS, yinFrame } from '../../core/bass';
import { rtaBands } from '../../core/spl/bands';
import { checkOctave } from '../../core/octave';

export interface LiveNote { note: string; hz: number; cents: number; clarity: number }
export interface HzFrame {
  /** Peak and RMS of the last `meterSamples` of the block, dBFS (0 = full scale); -Infinity when silent. */
  peakDb: number;
  rmsDb: number;
  /** The note being played, or null when the block is silent or not clearly periodic. */
  pitch: LiveNote | null;
  /** Third-octave levels, dB on the spectrum's own scale (relative, not SPL). `reliable` is false when too few FFT bins fell in the band. */
  bands: { nominal: number; db: number; reliable: boolean }[];
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Note name with octave and cents from a frequency (A4 = 440 Hz). */
export function noteOf(hz: number): { note: string; cents: number } {
  const m = 69 + 12 * Math.log2(hz / 440), r = Math.round(m);
  return { note: `${NAMES[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}`, cents: Math.round(100 * (m - r)) };
}

/**
 * The note of a block of live samples (30 Hz - 1 kHz), the way a tuner reads it: YIN on a low-passed, decimated copy, so the
 * period survives a phone microphone that drops the fundamental. Then an octave check: if the odd partials of f/2 are there,
 * the period found was the second harmonic's and the note is an octave lower. null when silent or not clearly periodic.
 */
export function livePitch(buf: Float32Array, sr: number): LiveNote | null {
  let e = 0; for (let i = 0; i < buf.length; i++) e += buf[i] * buf[i];
  if (e / buf.length < 1e-6) return null;
  const d = 4, low = bassBand(buf, sr, { ...DEFAULT_BASS, decimate: d, cutoffHz: 1100 }), dsr = sr / d;
  const tMin = Math.floor(dsr / 1000), tMax = Math.ceil(dsr / 30), W = low.length - tMax - 2;
  if (W < tMax) return null;
  const f = yinFrame(low, 0, W, tMin, tMax, 0.15, dsr);
  if (!(f.clarity >= 0.8) || !(f.hz > 0)) return null;
  const hz = checkOctave(buf, sr, f.hz, { minHz: 27 });
  return { ...noteOf(hz), hz, clarity: f.clarity };
}

/** Meter position 0..1 for an RMS level, on a decibel scale from -60 dBFS (empty) to 0 dBFS (full). */
export const levelOf = (rms: number) => (rms > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(rms) + 60) / 60)) : 0);

/**
 * One frame of Hz: `time` is the latest block of samples (8192 at 44.1/48 kHz is enough for two periods of B0), `spectrumDb`
 * its magnitude spectrum in dB per bin (fftSize / 2 bins, as AnalyserNode.getFloatFrequencyData gives). `lowSpectrum`, from a
 * longer FFT of the same input (e.g. 32768), serves the bands below 200 Hz, where the short one holds too few bins.
 */
export function hzFrame(time: Float32Array, spectrumDb: ArrayLike<number>, sampleRate: number, fftSize: number, meterSamples = 2048, lowSpectrum?: { db: ArrayLike<number>; fftSize: number }): HzFrame {
  let peak = 0, e = 0; const from = Math.max(0, time.length - meterSamples), n = time.length - from;
  for (let i = from; i < time.length; i++) { const a = Math.abs(time[i]); if (a > peak) peak = a; e += time[i] * time[i]; }
  const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
  return { peakDb: db(peak), rmsDb: db(Math.sqrt(e / Math.max(1, n))), pitch: livePitch(time, sampleRate), bands: rtaBands({ db: spectrumDb, fftSize }, lowSpectrum ?? null, sampleRate, { fmin: 25 }).map((b) => ({ nominal: b.nominal, db: b.db, reliable: b.reliable })) };
}
