/**
 * Live input for the Input screen: the microphone read as it is (no pre-gain, no browser processing), for a peak meter,
 * a tuner and a third-octave RTA. Nothing is recorded or sent anywhere; close() releases the microphone.
 */
import { bandsFromSpectrum } from '../engine/spl/bands';
import { livePitch } from './record';
import type { LiveNote } from './record';

export interface LiveFrame {
  /** Peak and RMS of the last block, dBFS (0 = full scale). -Infinity when silent. */
  peakDb: number;
  rmsDb: number;
  pitch: LiveNote | null;
  /** Third-octave levels, dB (relative: the browser's FFT scale, not SPL). */
  bands: { nominal: number; db: number }[];
}

export interface LiveInput { read(): LiveFrame; close(): void; sampleRate: number }

export async function openLiveInput(): Promise<LiveInput> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
    const analyser = ctx.createAnalyser(); analyser.fftSize = 8192; analyser.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const time = new Float32Array(analyser.fftSize), freq = new Float32Array(analyser.frequencyBinCount), sr = ctx.sampleRate, c = ctx;
    return {
      sampleRate: sr,
      read() {
        analyser.getFloatTimeDomainData(time); analyser.getFloatFrequencyData(freq);
        let peak = 0, e = 0; const from = time.length - 2048; // the last ~46 ms for the meter
        for (let i = from; i < time.length; i++) { const a = Math.abs(time[i]); if (a > peak) peak = a; e += time[i] * time[i]; }
        const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
        return { peakDb: db(peak), rmsDb: db(Math.sqrt(e / 2048)), pitch: livePitch(time, sr), bands: bandsFromSpectrum(freq, sr, analyser.fftSize).map((b) => ({ nominal: b.nominal, db: b.db })) };
      },
      close() { stream.getTracks().forEach((t) => t.stop()); c.close().catch(() => {}); },
    };
  } catch (e) { stream.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); throw e; }
}
