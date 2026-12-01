/**
 * Bass pitch, the way a tuner finds it: from the periodicity of the waveform, not from FFT peaks.
 *
 * Why: an 8192-point FFT at 44.1 kHz has 5.4 Hz bins, while E1 to F1 is 2.45 Hz and B0 to C1 1.84 Hz. A phone microphone also
 * removes most of the fundamental below ~100 Hz, and an unplugged bass hardly radiates it. The period of the waveform survives both:
 * harmonics 2, 3, 4... of 41.2 Hz still repeat every 24.3 ms, so a time-domain detector hears E1 even when 41.2 Hz itself is gone
 * (the "missing fundamental"), and its precision is set by the sampling, not by a bin width.
 *
 * Method: YIN (de Cheveigne and Kawahara 2002): difference function, cumulative-mean normalisation, absolute threshold, parabolic
 * interpolation of the dip. The signal is low-passed and decimated first (the bass lives below ~400 Hz), which makes the search
 * cheap and keeps guitars and cymbals out of the way.
 */

export interface BassOptions {
  /** Lowest and highest fundamental searched, Hz (B0 = 30.87 Hz on a 5-string bass; 400 Hz is above any bass line). */
  minHz: number;
  maxHz: number;
  /** Decimation factor after the low-pass (44.1 kHz / 8 = 5.5 kHz). */
  decimate: number;
  /** Low-pass corner before decimation, Hz. */
  cutoffHz: number;
  /** YIN absolute threshold on the normalised difference: lower is stricter. */
  threshold: number;
  /** Analysis hop in input samples (match the chroma hop to align frames). */
  hop: number;
}

export const DEFAULT_BASS: BassOptions = { minHz: 28, maxHz: 400, decimate: 8, cutoffHz: 450, threshold: 0.15, hop: 4096 };

export interface BassFrame {
  /** Fundamental, Hz, or 0 when no clear periodicity. */
  hz: number;
  /** 0..1: 1 - the normalised difference at the chosen period (how periodic the low band is). */
  clarity: number;
}

/** Second-order Butterworth low-pass, applied forward (biquad, direct form I). */
function lowpass(x: Float32Array, sr: number, fc: number): Float32Array {
  const w = Math.tan((Math.PI * fc) / sr), w2 = w * w, n = 1 / (1 + Math.SQRT2 * w + w2);
  const b0 = w2 * n, b1 = 2 * b0, b2 = b0, a1 = 2 * (w2 - 1) * n, a2 = (1 - Math.SQRT2 * w + w2) * n;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}

/** Low band of the signal at sr / decimate: two cascaded low-passes (4th order) then keep every `decimate`-th sample. */
export function bassBand(mono: Float32Array, sr: number, o: BassOptions = DEFAULT_BASS): Float32Array {
  const y = lowpass(lowpass(mono, sr, o.cutoffHz), sr, o.cutoffHz);
  const out = new Float32Array(Math.floor(y.length / o.decimate));
  for (let i = 0; i < out.length; i++) out[i] = y[i * o.decimate];
  return out;
}

/** YIN on one frame of `x` starting at `start`; `W` is the integration window, taus searched in [tMin, tMax]. */
export function yinFrame(x: Float32Array, start: number, W: number, tMin: number, tMax: number, threshold: number, sr: number): BassFrame {
  const d = new Float64Array(tMax + 2);
  for (let t = 1; t <= tMax + 1; t++) { let s = 0; for (let j = 0; j < W; j++) { const a = x[start + j] - x[start + j + t]; s += a * a; } d[t] = s; }
  // cumulative mean normalised difference
  const c = new Float64Array(tMax + 2); c[0] = 1; let run = 0;
  for (let t = 1; t <= tMax + 1; t++) { run += d[t]; c[t] = run > 0 ? (d[t] * t) / run : 1; }
  let tau = -1;
  for (let t = Math.max(2, tMin); t <= tMax; t++) {
    if (c[t] < threshold) { while (t + 1 <= tMax && c[t + 1] < c[t]) t++; tau = t; break; }
  }
  if (tau < 0) { // no dip under the threshold: take the global minimum, but report its (low) clarity
    let best = Math.max(2, tMin); for (let t = best + 1; t <= tMax; t++) if (c[t] < c[best]) best = t;
    tau = best;
  }
  const a = c[tau - 1], b = c[tau], e = c[tau + 1], den = a - 2 * b + e;
  const shift = den > 0 ? (0.5 * (a - e)) / den : 0;
  const period = tau + Math.max(-1, Math.min(1, shift));
  const clarity = Math.max(0, Math.min(1, 1 - b));
  return { hz: period > 0 ? sr / period : 0, clarity };
}

/** Bass fundamental per hop, aligned with frames of `hop` input samples (frame f covers [f*hop, f*hop + window)). */
export function trackBass(mono: Float32Array, sr: number, frames: number, frameSize: number, opts: Partial<BassOptions> = {}): BassFrame[] {
  const o = { ...DEFAULT_BASS, ...opts };
  const x = bassBand(mono, sr, o), dsr = sr / o.decimate;
  const tMin = Math.max(2, Math.floor(dsr / o.maxHz)), tMax = Math.ceil(dsr / o.minHz);
  const W = Math.max(tMax, Math.round(frameSize / o.decimate) - tMax - 2); // integrate over the frame, at least one longest period
  const out: BassFrame[] = [];
  for (let f = 0; f < frames; f++) {
    const centre = Math.round((f * o.hop + frameSize / 2) / o.decimate), start = Math.max(0, centre - Math.round((W + tMax) / 2));
    if (start + W + tMax + 2 > x.length) { out.push({ hz: 0, clarity: 0 }); continue; }
    let e = 0; for (let j = 0; j < W; j++) e += x[start + j] * x[start + j];
    out.push(e / W < 1e-9 ? { hz: 0, clarity: 0 } : yinFrame(x, start, W, tMin, tMax, o.threshold, dsr));
  }
  return out;
}

/* ---------- Notes in Hz (a tuner's view), for any app that wants them ---------- */

export interface NoteEvent {
  /** Scientific pitch name, e.g. "E1", "F♯2". */
  note: string;
  midi: number;
  /** Median measured frequency over the event, Hz. */
  hz: number;
  /** Median deviation from the equal-tempered note at A = 440 Hz, cents (-50..50). */
  cents: number;
  start: number;
  end: number;
  /** Median clarity (1 - YIN dip) over the event. */
  clarity: number;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

/**
 * The notes of a monophonic line (a bass, a voice, a single instrument) with their frequency and cents, from a time-domain pitch
 * track: frames whose clarity reaches `minClarity` and that round to the same semitone are joined; events shorter than
 * `minSeconds` are dropped. Works with a missing fundamental (phone microphones), down to B0. Polyphonic audio gives the lowest
 * clear periodicity at best: use it for lines, not chords.
 */
export function trackNotes(mono: Float32Array, sr: number, o: { minHz?: number; maxHz?: number; hop?: number; frame?: number; minClarity?: number; minSeconds?: number } = {}): NoteEvent[] {
  const minHz = o.minHz ?? 28, maxHz = o.maxHz ?? 1000, hop = o.hop ?? 1024, frame = o.frame ?? 8192, minClarity = o.minClarity ?? 0.8, minSeconds = o.minSeconds ?? 0.08;
  const decimate = Math.max(1, Math.min(8, Math.floor(sr / (maxHz * 5))));
  const frames = Math.max(0, Math.floor((mono.length - frame) / hop) + 1);
  const track = trackBass(mono, sr, frames, frame, { minHz, maxHz, decimate, cutoffHz: Math.min(sr / decimate / 2.5, maxHz * 1.6), hop });
  const out: NoteEvent[] = [];
  let cur: { midi: number; hz: number[]; c: number[]; start: number; end: number } | null = null;
  const flush = () => {
    if (cur && cur.end - cur.start >= minSeconds) {
      const hz = median(cur.hz), exact = 69 + 12 * Math.log2(hz / 440);
      out.push({ note: `${NAMES[((cur.midi % 12) + 12) % 12]}${Math.floor(cur.midi / 12) - 1}`, midi: cur.midi, hz, cents: Math.round(100 * (exact - cur.midi)), start: cur.start, end: cur.end, clarity: median(cur.c) });
    }
    cur = null;
  };
  track.forEach((t, f) => {
    const time = (f * hop + frame / 2) / sr;
    if (!(t.clarity >= minClarity) || !(t.hz > 0)) { flush(); return; }
    const midi = Math.round(69 + 12 * Math.log2(t.hz / 440));
    if (cur && cur.midi === midi) { cur.hz.push(t.hz); cur.c.push(t.clarity); cur.end = time + hop / sr; }
    else { flush(); cur = { midi, hz: [t.hz], c: [t.clarity], start: time, end: time + hop / sr }; }
  });
  flush();
  return out;
}
