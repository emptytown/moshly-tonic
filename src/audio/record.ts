import { DEFAULT_BASS, bassBand, yinFrame } from '../engine/bass';

/** Records from the microphone inside the page. The sound never leaves the browser: it is kept as a Blob and decoded like a dropped file. */

/**
 * Pre-amplification of the microphone, dB. The microphone is opened without the browser's automatic gain (it pumps and changes
 * what we measure), so a take comes in quieter than a voice-memo app that normalises; a fixed gain brings it up without pumping.
 */
export const PRE_GAIN_DB = 8;

/** Long enough for a song section or a rehearsal take; the analysis only ever reads 60 s of it. */
export const MAX_RECORD_SECONDS = 300;

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** The first container this browser can write (Safari writes MP4/AAC, the others WebM/Opus). */
export function pickMime(isSupported: (m: string) => boolean = (m) => MediaRecorder.isTypeSupported(m)): string | undefined {
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(isSupported);
}

export const extensionOf = (mime: string) => (/mp4|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm');

/** Human message for the ways getUserMedia fails. */
export function micErrorMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone access was blocked. Allow it in the browser address bar or settings, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on this device.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app.';
  return 'Recording could not start in this browser.';
}

export interface Recording {
  /** Seconds recorded so far. */
  elapsed(): number;
  /** Current loudness, 0 to 1 (RMS of the last few milliseconds). */
  level(): number;
  /** Ends the take and returns the sound. */
  stop(): Promise<{ blob: Blob; seconds: number; mime: string }>;
  /** Drops the take. */
  cancel(): void;
  /** The note being played right now, like a tuner (period of the waveform, so a phone's missing fundamental does not matter); null when unclear. */
  pitch(): LiveNote | null;
}

/** Meter position 0..1 for an RMS level, on a decibel scale from -60 dBFS (empty) to 0 dBFS (full): a quiet raw microphone still moves it. */
export const levelOf = (rms: number) => (rms > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(rms) + 60) / 60)) : 0);

export interface LiveNote { note: string; hz: number; cents: number; clarity: number }
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** Note name with octave and cents from a frequency (A4 = 440 Hz). */
export function noteOf(hz: number): { note: string; cents: number } {
  const m = 69 + 12 * Math.log2(hz / 440), r = Math.round(m);
  return { note: `${NAMES[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}`, cents: Math.round(100 * (m - r)) };
}

/** Asks for the microphone and starts recording. Echo cancelling, noise suppression and auto gain are off: they would change the music being measured. */
/**
 * The note of a block of live samples (30 Hz - 1 kHz), the way a tuner reads it: YIN on a low-passed, decimated copy, so the
 * period survives a phone microphone that drops the fundamental. null when the block is silent or not clearly periodic.
 */
export function livePitch(buf: Float32Array, sr: number): LiveNote | null {
  let e = 0; for (let i = 0; i < buf.length; i++) e += buf[i] * buf[i];
  if (e / buf.length < 1e-6) return null;
  const d = 4, low = bassBand(buf, sr, { ...DEFAULT_BASS, decimate: d, cutoffHz: 1100 }), dsr = sr / d;
  const tMin = Math.floor(dsr / 1000), tMax = Math.ceil(dsr / 30), W = low.length - tMax - 2;
  if (W < tMax) return null;
  const f = yinFrame(low, 0, W, tMin, tMax, 0.15, dsr);
  if (!(f.clarity >= 0.8) || !(f.hz > 0)) return null;
  return { ...noteOf(f.hz), hz: f.hz, clarity: f.clarity };
}

export async function startRecording(onLimit: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const mime = pickMime();
  const chunks: Blob[] = [];
  let ctx: AudioContext | null = null;
  let rec: MediaRecorder | null = null;
  let limit: ReturnType<typeof setTimeout> | undefined;
  const release = () => { stream.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); clearTimeout(limit); };
  let analyser: AnalyserNode;
  try {
    // microphone -> fixed pre-gain -> (recorder, analyser): what is recorded, metered and tuned is the same boosted signal
    ctx = new AudioContext();
    const gain = ctx.createGain(); gain.gain.value = 10 ** (PRE_GAIN_DB / 20);
    ctx.createMediaStreamSource(stream).connect(gain);
    const dest = ctx.createMediaStreamDestination(); gain.connect(dest);
    analyser = ctx.createAnalyser(); analyser.fftSize = 8192; // long enough for two periods of B0 (30.9 Hz) for the live note
    gain.connect(analyser);
    rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    limit = setTimeout(onLimit, MAX_RECORD_SECONDS * 1000);
    rec.start(1000);
  } catch (e) { release(); throw e; } // never leave the microphone open when setup fails half way
  const recorder = rec;
  const buf = new Float32Array(analyser.fftSize);
  const t0 = performance.now();

  return {
    elapsed: () => (performance.now() - t0) / 1000,
    level() {
      analyser.getFloatTimeDomainData(buf);
      let e = 0; const from = buf.length - 1024; for (let i = from; i < buf.length; i++) e += buf[i] * buf[i];
      return levelOf(Math.sqrt(e / 1024));
    },
    pitch() { analyser.getFloatTimeDomainData(buf); return livePitch(buf, ctx!.sampleRate); },
    stop: () => new Promise((resolve, reject) => {
      const seconds = (performance.now() - t0) / 1000, type = recorder.mimeType || mime || 'audio/webm';
      recorder.onstop = () => { release(); chunks.length ? resolve({ blob: new Blob(chunks, { type }), seconds, mime: type }) : reject(new Error('Nothing was recorded.')); };
      if (recorder.state === 'inactive') recorder.onstop(new Event('stop')); else recorder.stop();
    }),
    cancel() { recorder.onstop = null; if (recorder.state !== 'inactive') recorder.stop(); release(); },
  };
}
