/**
 * Live input for the Input screen: the microphone read as it is (no pre-gain, no browser processing), for a level meter,
 * a tuner and a third-octave RTA. Nothing is recorded or sent anywhere; close() releases the microphone.
 * Two analysers read the same input: 8192 points for the tuner, meter and the bands above 200 Hz, 32768 points for the bands
 * below (enough FFT bins in the 25-160 Hz thirds). The meter gets only the samples that arrived since the last read, measured
 * by the audio clock, so its Fast/Slow averages and LAeq see each sample once.
 */
import { HzMeter, hzFrame, type HzFrame, type HzLevels } from '@emptytown/mcore/tuner';

/** One frame of the live input: what MCore's Hz bridge reads from it, plus the meter's levels. */
export type LiveFrame = HzFrame & { levels: HzLevels };

export interface LiveInput { read(): LiveFrame; resetMeter(): void; close(): void; sampleRate: number }

export async function openLiveInput(): Promise<LiveInput> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
    const analyser = ctx.createAnalyser(); analyser.fftSize = 8192; analyser.smoothingTimeConstant = 0;
    const low = ctx.createAnalyser(); low.fftSize = 32768; low.smoothingTimeConstant = 0;
    const src = ctx.createMediaStreamSource(stream); src.connect(analyser); src.connect(low);
    const time = new Float32Array(analyser.fftSize), freq = new Float32Array(analyser.frequencyBinCount), lowFreq = new Float32Array(low.frequencyBinCount);
    const sr = ctx.sampleRate, c = ctx, meter = new HzMeter(sr);
    let last = c.currentTime;
    return {
      sampleRate: sr,
      read() {
        analyser.getFloatTimeDomainData(time); analyser.getFloatFrequencyData(freq); low.getFloatFrequencyData(lowFreq);
        const now = c.currentTime, fresh = Math.min(time.length, Math.max(0, Math.round((now - last) * sr))); last = now;
        meter.push(time.subarray(time.length - fresh));
        return { ...hzFrame(time, freq, sr, analyser.fftSize, 2048, { db: lowFreq, fftSize: low.fftSize }), levels: meter.read() };
      },
      resetMeter() { meter.reset(); },
      close() { stream.getTracks().forEach((t) => t.stop()); c.close().catch(() => {}); },
    };
  } catch (e) { stream.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); throw e; }
}
