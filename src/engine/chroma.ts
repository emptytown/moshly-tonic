/**
 * Our own chroma front-end, plain TypeScript.
 *
 * Plain chroma (HPCP) adds up every partial it sees, so the 3rd harmonic of a C also lights up G and the 5th lights up E.
 * Here each spectral peak is explained by the *fundamental* that produces it: for every candidate note we sum the peaks that
 * sit on its harmonic series, keep the best note, remove the peaks it explains, and repeat. Only the fundamentals are then
 * folded into the 12 pitch classes. The recording's tuning is estimated first, so the note grid follows the music.
 */
import type { ChromaFeatures } from './types';
import { estimateTuningCents, type PeakFrame } from './pitch';
import { trackBass } from './bass';
import { FFT } from './fft';
import { spectralPeaks } from './spectral';
import { blackmanHarris62 } from './window';

export interface OwnChromaOptions {
  fftSize: number;
  hop: number;
  /** Highest harmonic considered when scoring a candidate fundamental. */
  harmonics: number;
  /** Weight given to harmonic h is 1 / h^rolloff. */
  rolloff: number;
  /**
   * Partials up to this harmonic of an explained note are removed from the peak list, although only the first `harmonics` score.
   * Real instruments have more than 8 audible partials; if the 9th..16th stay behind, a later round credits them to a
   * wrong fundamental (the 9th and 12th partials of C look like harmonics 6 and 8 of G). Default = `harmonics` (no extra
   * cancellation): 16 removes that leak on synthetic notes but cost one real song's key on the 13-song set (docs/math-audit.md, section 9).
   */
  cancelHarmonics: number;
  /** Power applied to peak magnitudes (relative to the strongest peak) before summing: < 1 tames loud peaks. */
  compress: number;
  /** How close, in cents, a peak must be to a harmonic of the candidate to count. */
  toleranceCents: number;
  /** Most notes explained per frame. */
  maxNotes: number;
  /** Stop when the next note is weaker than this share of the first one. */
  stopRatio: number;
  /** Peaks weaker than this share of the strongest peak are ignored. */
  peakFloor: number;
  /** A fundamental below this frequency counts as "bass". */
  bassMaxHz: number;
  /** Candidate fundamentals, MIDI note numbers. */
  lowNote: number;
  highNote: number;
  /** Notes explained by a single partial are scaled by this, so a note with several harmonics beats a lone partial. */
  singlePartialFactor: number;
  /**
   * Stiffness of the strings, as the inharmonicity coefficient B at mid register (0 = ideal harmonic series). A stiff string
   * (piano, harp, low guitar strings) has its partial h at h * f0 * sqrt(1 + B h^2), a little sharp and more so the higher the
   * partial (Fletcher, 1964). B is larger in the bass and the top octaves; `stiffnessAt` gives that shape.
   */
  inharmonicity: number;
  /**
   * Longer analysis frame for the low register (0 = off). An 8192-point frame at 44.1 kHz has 5.4 Hz bins: below about 130 Hz
   * neighbouring semitones are 1 to 3 bins apart, peaks merge and their frequencies are off by 12 cents or more. A frame of
   * `bassFftSize` points centred on the same instant resolves them (time resolution is not needed down there: bass notes last).
   */
  bassFftSize: number;
  /** With `bassFftSize`: below this frequency the long frame's peaks replace the short frame's ones for the whole chroma, not only the bass. */
  bassSplitHz: number;
  /**
   * Tolerance that follows the frequency resolution (0 = off: fixed `toleranceCents`). A peak may sit this many cents from a harmonic:
   * max(minToleranceCents, the cents spanned by `toleranceBins` FFT bins at that frequency), capped at `toleranceCents`.
   * At 2 kHz half a bin is 2 cents, so +-40 cents accepted a fifth of a semitone that no peak error needs, and let partials 7, 11, 13 pass as notes.
   */
  minToleranceCents: number;
  toleranceBins: number;
  /**
   * Spectral whitening, 0..1 (0 = off). The magnitude spectrum is divided by its own envelope (a moving average over +-1/6 octave)
   * raised to this power before peaks are picked, so a soft high note is not drowned by a loud low one and the timbre of the
   * instrument weighs less than its pitches (Mauch and Dixon 2010 use a similar standardisation for NNLS chroma).
   */
  whiten: number;
  /** Leave the bass notes (fundamental below `bassMaxHz`) out of `chroma`, so chroma (treble) and bass are separate evidence. */
  trebleOnly: boolean;
  /**
   * Bass line from a time-domain pitch tracker (bass.ts, the way a tuner works) instead of FFT peaks: 0 = off, 1 = the bass chroma
   * of every frame with a clear low periodicity becomes that one note, 2 = also add that note to the chroma (weight `bassIntoChroma`),
   * 3 = explain that note's partials first in the frame (no phantom fifth or third from its overtones), then as 1 for the bass chroma.
   */
  bassTracker: 0 | 1 | 2 | 3;
  /** Minimum clarity (1 - YIN dip) for the tracker's note to be trusted. */
  bassClarity: number;
  /** With bassTracker 2: the tracked note is added to the frame chroma at this share of the frame's strongest note. */
  bassIntoChroma: number;
}

/** Relative string stiffness by MIDI note: about 3x in the bass strings (short, thick) and 4x at the top, 1 in the middle. */
export const stiffnessAt = (note: number) => (note < 48 ? 3.3 : note < 72 ? 1 : 4);

export const DEFAULT_OWN_CHROMA: OwnChromaOptions = {
  fftSize: 8192, hop: 4096, harmonics: 8, cancelHarmonics: 8, rolloff: 0.5, compress: 0.5, toleranceCents: 40, maxNotes: 6, stopRatio: 0.15,
  peakFloor: 0.02, bassMaxHz: 250, lowNote: 33, highNote: 88, singlePartialFactor: 0.5, inharmonicity: 0,
  bassFftSize: 0, bassSplitHz: 160, minToleranceCents: 0, toleranceBins: 1, whiten: 0, trebleOnly: false, bassTracker: 0, bassClarity: 0.6, bassIntoChroma: 0.5,
};

const midiHz = (m: number, cents: number) => 440 * 2 ** ((m - 69) / 12 + cents / 1200);
const unitMax = (v: Float32Array) => { let m = 0; for (const x of v) if (x > m) m = x; if (m > 0) for (let i = 0; i < v.length; i++) v[i] /= m; return v; };

/** Index of the unused peak closest to `hz` within `tol` (ratio), or -1. Peaks are sorted by frequency. */
function nearest(freqs: Float64Array, used: Uint8Array, hz: number, tol: number): number {
  let lo = 0, hi = freqs.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (freqs[mid] < hz) lo = mid + 1; else hi = mid; }
  let best = -1, bestD = Infinity;
  for (let i = Math.max(0, lo - 1); i <= Math.min(freqs.length - 1, lo); i++) {
    if (used[i]) continue;
    const d = Math.abs(Math.log(freqs[i] / hz));
    if (d < bestD && d <= tol) { best = i; bestD = d; }
  }
  return best;
}

/** Pitch-class activations of one frame from its spectral peaks (sorted by frequency). Returns [chroma, bass], both un-normalised. */
export function explainFrame(freqs: Float64Array, mags: Float64Array, tuningCents: number, o: OwnChromaOptions, binHzAt: (hz: number) => number = () => 0, seedHz = 0): [Float32Array, Float32Array] {
  const chroma = new Float32Array(12), bass = new Float32Array(12);
  if (!freqs.length) return [chroma, bass];
  const tol = (o.toleranceCents / 1200) * Math.LN2;
  /** Log-ratio tolerance at `hz`: fixed, or following the FFT resolution there (see `minToleranceCents`). */
  const tolAt = (hz: number) => {
    const bin = binHzAt(hz);
    if (!(o.minToleranceCents > 0) || !(bin > 0)) return tol;
    const cents = Math.min(o.toleranceCents, Math.max(o.minToleranceCents, 1200 * Math.log2(1 + (o.toleranceBins * bin) / hz)));
    return (cents / 1200) * Math.LN2;
  };
  const used = new Uint8Array(freqs.length);
  const weight = Array.from({ length: o.harmonics }, (_, i) => 1 / (i + 1) ** o.rolloff);
  let first = 0;
  // A bass note already known from the time-domain tracker is explained first, at its measured frequency (not the semitone grid)
  // and with stretched partials: its 3rd and 5th harmonics then cannot be taken for a separate fifth or third.
  if (seedHz > 0) {
    const B = o.inharmonicity > 0 ? o.inharmonicity * 3.3 : 3e-4, maxH = Math.max(o.harmonics, o.cancelHarmonics);
    let sc = 0;
    for (let h = 1; h <= maxH; h++) {
      const hz = seedHz * h * Math.sqrt(1 + B * h * h);
      if (hz > freqs[freqs.length - 1] * 1.05) break;
      const p = nearest(freqs, used, hz, tolAt(hz));
      if (p >= 0) { if (h <= o.harmonics) sc += weight[h - 1] * mags[p]; used[p] = 1; }
    }
    const pc = ((Math.round(69 + 12 * Math.log2(seedHz / 440) - tuningCents / 100) % 12) + 12) % 12;
    chroma[pc] += sc; if (seedHz < o.bassMaxHz) bass[pc] += sc;
    first = sc;
  }
  for (let round = 0; round < o.maxNotes; round++) {
    let bestS = 0, bestNote = -1;
    let bestMatches: number[] = [];
    for (let note = o.lowNote; note <= o.highNote; note++) {
      const f0 = midiHz(note, tuningCents), B = o.inharmonicity * stiffnessAt(note);
      let s = 0; const matches: number[] = [];
      for (let h = 1; h <= o.harmonics; h++) {
        const hz = f0 * h * (B > 0 ? Math.sqrt(1 + B * h * h) : 1);
        if (hz > freqs[freqs.length - 1] * 1.05) break;
        const p = nearest(freqs, used, hz, tolAt(hz));
        if (p >= 0) { s += weight[h - 1] * mags[p]; matches.push(p); }
      }
      if (matches.length === 1) s *= o.singlePartialFactor;
      if (s > bestS) { bestS = s; bestNote = note; bestMatches = matches; }
    }
    if (bestNote < 0) break;
    if (round === 0 && first === 0) first = bestS;
    else if (bestS < o.stopRatio * first) break;
    const pc = ((bestNote % 12) + 12) % 12;
    const isBass = midiHz(bestNote, tuningCents) < o.bassMaxHz;
    if (!(o.trebleOnly && isBass)) chroma[pc] += bestS;
    if (isBass) bass[pc] += bestS;
    for (const p of bestMatches) used[p] = 1;
    // Cancel the partials beyond the scored ones too (see `cancelHarmonics`).
    const f0 = midiHz(bestNote, tuningCents), B = o.inharmonicity * stiffnessAt(bestNote);
    for (let h = o.harmonics + 1; h <= o.cancelHarmonics; h++) {
      const hz = f0 * h * (B > 0 ? Math.sqrt(1 + B * h * h) : 1);
      if (hz > freqs[freqs.length - 1] * 1.05) break;
      const p = nearest(freqs, used, hz, tolAt(hz));
      if (p >= 0) used[p] = 1;
    }
  }
  return [chroma, bass];
}

/** Divide a magnitude spectrum by its envelope (mean over +-1/6 octave around each bin) to the power `w`. */
export function whitenInPlace(mag: Float32Array | Float64Array, w: number, env = new Float64Array(mag.length), csum = new Float64Array(mag.length + 1)): void {
  const n = mag.length, r = 2 ** (1 / 6);
  csum[0] = 0; for (let k = 0; k < n; k++) csum[k + 1] = csum[k] + mag[k];
  for (let k = 1; k < n; k++) { const a = Math.max(1, Math.floor(k / r)), b = Math.min(n - 1, Math.ceil(k * r)); env[k] = (csum[b + 1] - csum[a]) / (b - a + 1); }
  let floor = 0; for (let k = 1; k < n; k++) floor = Math.max(floor, env[k]); floor *= 1e-4;
  for (let k = 1; k < n; k++) mag[k] = mag[k] / Math.pow(env[k] + floor, w);
}

/** Whole-signal features in the shape the key stage consumes (`ChromaFeatures`). */
export function extractChromaOwn(mono: Float32Array, sr: number, progress: (f: number) => void = () => {}, opts: Partial<OwnChromaOptions> & { tune?: boolean } = {}): ChromaFeatures {
  const o = { ...DEFAULT_OWN_CHROMA, ...opts };
  const n = mono.length, N = o.fftSize;
  const frames = Math.max(1, Math.floor((n - N) / o.hop) + 1);
  const fft = new FFT(N), win = blackmanHarris62(N), mag = new Float32Array(N / 2 + 1), frame = new Float32Array(N);
  const env = new Float64Array(N / 2 + 1), csum = new Float64Array(N / 2 + 2);
  const energy: number[] = [], peaks: ({ f: Float64Array; m: Float64Array } | null)[] = [];
  const L = o.bassFftSize > N ? o.bassFftSize : 0;
  const lfft = L ? new FFT(L) : null, lwin = L ? blackmanHarris62(L) : null, lmag = L ? new Float32Array(L / 2 + 1) : null, lframe = L ? new Float32Array(L) : null;
  const split = L ? o.bassSplitHz : 0;
  let centroidNum = 0, centroidDen = 0;

  for (let f = 0; f < frames; f++) {
    const off = f * o.hop;
    if (off + N <= n) frame.set(mono.subarray(off, off + N)); else { frame.fill(0); frame.set(mono.subarray(off)); }
    let e = 0;
    for (let i = 0; i < N; i++) e += frame[i] * frame[i];
    const rms = Math.sqrt(e / N);
    energy.push(rms);
    if (rms < 1e-4) { peaks.push(null); continue; }
    fft.magnitude(frame, win, mag);
    for (let k = 1; k < mag.length; k++) { centroidNum += ((k * sr) / N) * mag[k] * rms; centroidDen += mag[k] * rms; }
    if (o.whiten > 0) whitenInPlace(mag, o.whiten, env, csum); // after the centroid, which must describe the real spectrum
    let pk = spectralPeaks(mag, sr, N, { minHz: 40, maxHz: 5000, maxPeaks: 80, relThreshold: o.peakFloor });
    if (L) {
      // The long frame is centred on the short one. A sine's peak grows with the window length, so its magnitudes are scaled by N / L to
      // sit on the same scale as the short frame's before the two sets of peaks are merged at `split` Hz.
      const start = off + N / 2 - L / 2;
      lframe!.fill(0);
      for (let i = 0; i < L; i++) { const j = start + i; if (j >= 0 && j < n) lframe![i] = mono[j]; }
      lfft!.magnitude(lframe!, lwin!, lmag!);
      const shortTop = pk.reduce((m, p) => Math.max(m, p.mag), 0);
      const low = spectralPeaks(lmag!, sr, L, { minHz: 30, maxHz: split, maxPeaks: 40, relThreshold: 0 }).map((p) => ({ freq: p.freq, mag: (p.mag * N) / L }))
        .filter((p) => p.mag >= o.peakFloor * shortTop);
      pk = [...low, ...pk.filter((p) => p.freq >= split)];
    }
    pk.sort((a, b) => a.freq - b.freq);
    const top = pk.reduce((m, p) => Math.max(m, p.mag), 0) || 1;
    peaks.push({ f: Float64Array.from(pk, (p) => p.freq), m: Float64Array.from(pk, (p) => (p.mag / top) ** o.compress) });
    if (f % 32 === 0) progress((0.6 * f) / frames);
  }

  const tuningCents = o.tune === false ? 0 : estimateTuningCents(peaks.filter((p): p is { f: Float64Array; m: Float64Array } => !!p).map((p): PeakFrame => ({ f: Float32Array.from(p.f), m: Float32Array.from(p.m) })));
  const chroma: Float32Array[] = [], bass: Float32Array[] = [];
  const track = o.bassTracker ? trackBass(mono, sr, frames, N, { hop: o.hop }) : null;
  const trusted = (f: number) => { const t = track?.[f]; return t && t.clarity >= o.bassClarity && t.hz > 0 && t.hz <= o.bassMaxHz ? t.hz : 0; };
  for (let f = 0; f < frames; f++) {
    const p = peaks[f];
    if (!p) { chroma.push(new Float32Array(12)); bass.push(new Float32Array(12)); continue; }
    const [c, b] = explainFrame(p.f, p.m, tuningCents, o, (hz) => (L && hz < split * 1.05 ? sr / L : sr / N), o.bassTracker === 3 ? trusted(f) : 0);
    chroma.push(unitMax(c)); bass.push(unitMax(b));
    if (f % 32 === 0) progress(0.6 + (0.4 * f) / frames);
  }
  if (track) {
    track.forEach((t, f) => {
      if (!trusted(f)) return;
      const pc = ((Math.round(69 + 12 * Math.log2(t.hz / 440) - tuningCents / 100) % 12) + 12) % 12;
      const b = new Float32Array(12); b[pc] = 1; bass[f] = b;
      if (o.bassTracker === 2) chroma[f][pc] = Math.max(chroma[f][pc], o.bassIntoChroma);
    });
  }
  progress(1);
  return { frameSeconds: o.hop / sr, energy, chroma, bass, tuningCents, centroidHz: centroidDen > 0 ? centroidNum / centroidDen : 0 };
}
