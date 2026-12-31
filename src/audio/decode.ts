import { ACCEPTED_EXTENSIONS, ANALYSIS_SAMPLE_RATE, MAX_DECODE_SECONDS, MAX_FILE_BYTES } from '../analysis/constants';
import { oggDuration, sniffHeader, type HeaderInfo } from './header';
import { parseWav } from './wav';
import { t } from '../lib/lang';

export interface Decoded {
  name: string;
  size: number;
  audio: AudioBuffer;
  duration: number;
  header: HeaderInfo;
  /** Coarse min/max envelope of channel 0 for the overview strip. */
  overview: { min: Float32Array; max: Float32Array };
}

/** A file longer than what is decoded: said as it is, unlike the decoder's own errors. */
class TooLong extends Error {
  constructor(seconds: number) { super(t('This file is {n} min long. Decoding is limited to {max} min; trim it first.', { n: (seconds / 60).toFixed(0), max: MAX_DECODE_SECONDS / 60 })); }
}

/** Returns a human message when the file is not acceptable, otherwise null. */
export function validateFile(file: { name: string; size: number }): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) return t('Unsupported format ".{ext}". Use WAV, MP3, FLAC or OGG.', { ext });
  if (file.size > MAX_FILE_BYTES) return t('File is {size} MB. The free plan accepts up to 25 MB.', { size: (file.size / 1048576).toFixed(1) });
  if (file.size === 0) return t('The file is empty.');
  return null;
}

export function minMax(data: Float32Array, from: number, to: number, maxSteps = 256): [number, number] {
  const a = Math.max(0, Math.floor(from)), b = Math.min(data.length, Math.ceil(to));
  if (b <= a) return [0, 0];
  const step = Math.max(1, Math.floor((b - a) / maxSteps));
  let lo = 1, hi = -1;
  for (let i = a; i < b; i += step) { const v = data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}

export function overviewOf(data: Float32Array, buckets: number) {
  const min = new Float32Array(buckets), max = new Float32Array(buckets);
  const per = data.length / buckets;
  for (let i = 0; i < buckets; i++) [min[i], max[i]] = minMax(data, i * per, (i + 1) * per, 64);
  return { min, max };
}

export async function decodeFile(file: File): Promise<Decoded> {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  return decodeBuffer(await file.arrayBuffer(), file.name, file.size);
}

/** Safari (and some other browsers) reject some AudioContext sampleRate values: fall back to the device rate. The decoded audio is then resampled to the analysis rate (`toAnalysisRate`). */
export function makeContext(Ctor: typeof AudioContext = AudioContext): AudioContext {
  try { return new Ctor({ sampleRate: ANALYSIS_SAMPLE_RATE }); } catch { /* NotSupportedError */ }
  try { return new Ctor(); } catch { /* prefixed only */ }
  const W = (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (W) return new W();
  throw new Error(t('This browser cannot decode audio.'));
}

/** The analysis runs at one sample rate: resample (with the browser's own resampler) when the decoder gave another one, e.g. 48 kHz after a rejected `sampleRate`. */
export async function toAnalysisRate(audio: AudioBuffer): Promise<AudioBuffer> {
  if (Math.abs(audio.sampleRate - ANALYSIS_SAMPLE_RATE) < 1) return audio;
  const off = new OfflineAudioContext(audio.numberOfChannels, Math.max(1, Math.ceil(audio.duration * ANALYSIS_SAMPLE_RATE)), ANALYSIS_SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start();
  return off.startRendering();
}

/** WAV is read by Tonic (wav.ts) so it never depends on the browser's decoder; everything else, and a WAV it cannot read, goes to decodeAudioData. */
async function decodeWith(ctx: BaseAudioContext, buf: ArrayBuffer, header: HeaderInfo): Promise<AudioBuffer> {
  if (header.format === 'wav') {
    const w = parseWav(buf);
    if (w && w.channels[0].length > 0) {
      if (w.channels[0].length / w.sampleRate > MAX_DECODE_SECONDS) throw new TooLong(w.channels[0].length / w.sampleRate);
      try {
        const b = ctx.createBuffer(w.channels.length, w.channels[0].length, w.sampleRate);
        w.channels.forEach((c, i) => b.copyToChannel(c, i));
        return b;
      } catch { /* a sample rate this browser cannot hold in an AudioBuffer: let its decoder try */ }
    }
  }
  return ctx.decodeAudioData(buf);
}

/** Decodes bytes that are already in memory (a dropped file, or a recording made in the app). */
export async function decodeBuffer(buf: ArrayBuffer, name: string, size: number): Promise<Decoded> {
  const header = sniffHeader(new Uint8Array(buf, 0, Math.min(buf.byteLength, 4 * 1024 * 1024)).slice(), buf.byteLength);
  if (header.format === 'ogg' && header.durationSeconds == null) {
    const tailFrom = Math.max(0, buf.byteLength - 65536);
    const d = oggDuration(new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096)), new Uint8Array(buf, tailFrom));
    if (d && Number.isFinite(d)) header.durationSeconds = d;
  }
  // A frame count or a header duration is certain; size over bitrate is a guess (cover art, variable bitrate), so only act on it when it is far over.
  if (header.durationSeconds && header.durationSeconds > MAX_DECODE_SECONDS * (header.durationApproximate ? 2 : 1)) {
    throw new TooLong(header.durationSeconds);
  }
  const ctx = makeContext();
  try {
    const audio = await toAnalysisRate(await decodeWith(ctx, buf, header));
    if (audio.duration > MAX_DECODE_SECONDS) throw new TooLong(audio.duration);
    return { name, size, audio, duration: audio.duration, header, overview: overviewOf(audio.getChannelData(0), 1200) };
  } catch (e) {
    if (e instanceof TooLong) throw e;
    throw new Error(t('This browser could not decode the file. It may be damaged or use an unsupported codec.'));
  } finally {
    ctx.close().catch(() => {});
  }
}

/** Copies the channels of a region into new arrays (mono files use the same array for left and right). */
export function extractRegion(audio: AudioBuffer, start: number, end: number) {
  const sr = audio.sampleRate;
  const a = Math.max(0, Math.floor(start * sr)), b = Math.min(audio.length, Math.ceil(end * sr));
  const left = audio.getChannelData(0).slice(a, b);
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1).slice(a, b) : left;
  return { left, right, sampleRate: sr };
}

/**
 * Several parts of the file joined end to end (Excluded: everything outside the slots). Each join gets a 10 ms
 * raised-cosine fade out and in, so the cut does not click; the gain is otherwise untouched.
 */
export function extractParts(audio: AudioBuffer, parts: { start: number; end: number }[], fadeSeconds = 0.01) {
  const sr = audio.sampleRate, n = Math.round(fadeSeconds * sr);
  const spans = parts.map((p) => [Math.max(0, Math.floor(p.start * sr)), Math.min(audio.length, Math.ceil(p.end * sr))] as const).filter(([a, b]) => b > a);
  const len = spans.reduce((s, [a, b]) => s + b - a, 0);
  const join = (ch: Float32Array) => {
    const out = new Float32Array(len);
    let o = 0;
    spans.forEach(([a, b], i) => {
      out.set(ch.subarray(a, b), o);
      const m = Math.min(n, Math.floor((b - a) / 2));
      for (let k = 0; k < m; k++) {
        const g = 0.5 - 0.5 * Math.cos((Math.PI * k) / m);
        if (i > 0) out[o + k] *= g; // fade in after a join
        if (i < spans.length - 1) out[o + (b - a) - 1 - k] *= g; // fade out before a join
      }
      o += b - a;
    });
    return out;
  };
  const left = join(audio.getChannelData(0));
  const right = audio.numberOfChannels > 1 ? join(audio.getChannelData(1)) : left;
  return { left, right, sampleRate: sr };
}
