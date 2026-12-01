/**
 * Live input for the Input screen: the microphone read as it is (no pre-gain, no browser processing), for a peak meter,
 * a tuner and a third-octave RTA. Nothing is recorded or sent anywhere; close() releases the microphone.
 */
import { hzFrame, type HzFrame } from '../mcore/bridges/hz';

/** One frame of the live input: what MCore's Hz bridge reads from it. */
export type LiveFrame = HzFrame;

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
      read() { analyser.getFloatTimeDomainData(time); analyser.getFloatFrequencyData(freq); return hzFrame(time, freq, sr, analyser.fftSize); },
      close() { stream.getTracks().forEach((t) => t.stop()); c.close().catch(() => {}); },
    };
  } catch (e) { stream.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); throw e; }
}
