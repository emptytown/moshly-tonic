/**
 * Tempo: how many beats per minute, from the sound alone.
 *
 * 1. Onset strength (where notes and drum hits start): a short-time spectrum in log-spaced bands, log-compressed so a soft hi-hat
 *    and a loud kick both count, then the half-wave rectified rise of each band from one frame to the next, summed over bands, with
 *    its local mean removed (Bello et al. 2005, "A tutorial on onset detection in music signals"; Klapuri 1999 for the band split).
 * 2. Periodicity: the autocorrelation of that envelope. A tempo with period T also shows peaks at 2T, 3T and 4T, so each candidate
 *    is scored on the comb of its multiples, read with linear interpolation at fractional lags. The comb rewards the true period and,
 *    since 4T is measured four times more finely than T, gives sub-frame precision (well under 1 % at 120 BPM).
 * 3. Which octave: 60 and 120 BPM fit the same pulse train. A log-normal prior centred on 120 BPM with one octave of spread, as in
 *    Ellis (2007), "Beat tracking by dynamic programming", picks the tempo listeners tap most often; the half and double are reported.
 *
 * Every step is plain arithmetic on the samples; no part comes from another library.
 */
import { FFT } from './fft';
import { hann } from './window';

export interface TempoOptions {
  /** STFT frame and hop for the onset envelope, samples at 44.1 kHz. A 256-sample hop is 5.8 ms. */
  frame: number;
  hop: number;
  /** Number of log-spaced bands between `lowHz` and `highHz`. */
  bands: number;
  lowHz: number;
  highHz: number;
  /** Compression: log(1 + gamma * magnitude). */
  gamma: number;
  /** Tempo search range, BPM. */
  minBpm: number;
  maxBpm: number;
  /** Centre and spread (octaves) of the log-normal tempo prior. */
  priorBpm: number;
  priorOctaves: number;
  /** Multiples of the period scored by the comb, and the weight of multiple k is 1 / k^combDecay. */
  combMultiples: number;
  combDecay: number;
}

export const DEFAULT_TEMPO: TempoOptions = {
  frame: 2048, hop: 256, bands: 24, lowHz: 40, highHz: 8000, gamma: 100,
  minBpm: 40, maxBpm: 208, priorBpm: 120, priorOctaves: 1, combMultiples: 4, combDecay: 0.5,
};

export interface TempoResult {
  /** Best tempo, BPM; null when no regular pulse was found. */
  bpm: number | null;
  /** 0..1: how much the winning period stands out from the others. */
  confidence: number;
  /** Half and double of the best tempo (when within 30-300 BPM). */
  alternatives: number[];
  /** Onset strength per hop (for display or further analysis). */
  onset: Float32Array;
  hopSeconds: number;
}

/** Onset strength envelope: one value per hop. */
export function onsetEnvelope(mono: Float32Array, sr: number, o: TempoOptions = DEFAULT_TEMPO): Float32Array {
  const N = o.frame, hop = o.hop, fft = new FFT(N), win = hann(N), mag = new Float32Array(N / 2 + 1), frame = new Float32Array(N);
  const frames = Math.max(0, Math.floor((mono.length - N) / hop) + 1);
  // band edges in bins, log-spaced
  const edges: number[] = [];
  for (let b = 0; b <= o.bands; b++) edges.push(Math.max(1, Math.round(((o.lowHz * (o.highHz / o.lowHz) ** (b / o.bands)) * N) / sr)));
  const prev = new Float32Array(o.bands), cur = new Float32Array(o.bands), env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    frame.set(mono.subarray(f * hop, f * hop + N));
    fft.magnitude(frame, win, mag);
    let s = 0;
    for (let b = 0; b < o.bands; b++) {
      let e = 0; const a = edges[b], z = Math.max(a + 1, edges[b + 1]);
      for (let k = a; k < z && k < mag.length; k++) e += mag[k];
      cur[b] = Math.log1p((o.gamma * e) / (z - a));
      if (f > 0) s += Math.max(0, cur[b] - prev[b]);
    }
    prev.set(cur);
    env[f] = s;
  }
  // remove the local mean (about 0.4 s), keep the rises
  const half = Math.max(1, Math.round((0.2 * sr) / hop)), out = new Float32Array(frames);
  let acc = 0, lo = 0, hi = -1;
  for (let f = 0; f < frames; f++) {
    while (hi < Math.min(frames - 1, f + half)) acc += env[++hi];
    while (lo < f - half) acc -= env[lo++];
    out[f] = Math.max(0, env[f] - acc / (hi - lo + 1));
  }
  return out;
}

/** Autocorrelation of x for lags 0..maxLag, normalised by the number of overlapping terms. */
function autocorr(x: Float32Array, maxLag: number): Float64Array {
  const n = x.length, r = new Float64Array(maxLag + 1);
  let mean = 0; for (let i = 0; i < n; i++) mean += x[i]; mean /= Math.max(1, n);
  for (let L = 0; L <= maxLag && L < n; L++) {
    let s = 0; for (let i = 0; i + L < n; i++) s += (x[i] - mean) * (x[i + L] - mean);
    r[L] = s / (n - L);
  }
  return r;
}
const at = (r: Float64Array, lag: number) => { const i = Math.floor(lag), t = lag - i; return i + 1 < r.length ? r[i] * (1 - t) + r[i + 1] * t : i < r.length ? r[i] : 0; };

/** Comb score of a period (in hops) on the autocorrelation. */
function combScore(r: Float64Array, period: number, o: TempoOptions): number {
  let s = 0, w = 0;
  for (let k = 1; k <= o.combMultiples; k++) { if (k * period >= r.length - 1) break; const wk = 1 / k ** o.combDecay; s += wk * at(r, k * period); w += wk; }
  return w > 0 ? s / w : 0;
}

export function estimateTempo(mono: Float32Array, sr: number, opts: Partial<TempoOptions> = {}): TempoResult {
  const o = { ...DEFAULT_TEMPO, ...opts };
  const hopSeconds = o.hop / sr;
  const onset = onsetEnvelope(mono, sr, o);
  const none: TempoResult = { bpm: null, confidence: 0, alternatives: [], onset, hopSeconds };
  const maxPeriod = 60 / o.minBpm / hopSeconds;
  if (onset.length < 4 * (60 / o.maxBpm / hopSeconds) || onset.every((v) => v === 0)) return none;
  const r = autocorr(onset, Math.min(onset.length - 1, Math.ceil(maxPeriod * o.combMultiples) + 2));
  if (!(r[0] > 0)) return none;

  // scan the tempo range on a 0.1 BPM grid
  const scores: { bpm: number; raw: number; s: number }[] = [];
  for (let bpm = o.minBpm; bpm <= o.maxBpm + 1e-9; bpm += 0.1) {
    const raw = combScore(r, 60 / bpm / hopSeconds, o) / r[0];
    const prior = Math.exp(-0.5 * (Math.log2(bpm / o.priorBpm) / o.priorOctaves) ** 2);
    scores.push({ bpm, raw, s: Math.max(0, raw) * prior });
  }
  let best = 0; for (let i = 1; i < scores.length; i++) if (scores[i].s > scores[best].s) best = i;
  if (!(scores[best].s > 0)) return none;
  // parabolic refinement of the peak on the grid
  let bpm = scores[best].bpm;
  if (best > 0 && best < scores.length - 1) {
    const a = scores[best - 1].s, b = scores[best].s, c = scores[best + 1].s, d = a - 2 * b + c;
    if (d < 0) bpm += (0.1 * 0.5 * (a - c)) / d;
  }
  // confidence: how far the winner's raw periodicity stands above the typical one, squashed to 0..1
  const raws = scores.map((x) => x.raw).sort((x, y) => x - y), median = raws[raws.length >> 1];
  const spread = raws[raws.length - 1] - median;
  const confidence = spread > 0 ? Math.max(0, Math.min(1, (scores[best].raw - median) / (spread + 1e-9))) * Math.min(1, scores[best].raw * 4) : 0;
  const alternatives = [bpm / 2, bpm * 2].filter((x) => x >= 30 && x <= 300).map((x) => Math.round(x * 10) / 10);
  return { bpm, confidence, alternatives, onset, hopSeconds };
}

/** What loopTempo found: the tempo, how many beats the file holds, and how well its onsets sit on that grid from time zero. */
export interface LoopTempo { bpm: number; beats: number; score: number }

/** Grid score above which a file counts as a loop cut to whole bars. On 460 random 4-16 s cuts of the real songs it never
 * exceeded 0.19 (99 % below 0.15); the one real loop measured so far (an a cappella vocal) scores 0.29. More loops will move it. */
export const LOOP_GRID_MIN = 0.25;

/**
 * Attack times for phase work: the rise of the compressed energy (E^0.3) in 10 ms frames, 2.5 ms apart, stamped at the frame
 * centre. The tempo's spectral-flux envelope uses long frames and log compression, so its peaks come 20-35 ms before the
 * attack (fine for periods, wrong for phase); this one is within a few ms.
 */
export function attackEnvelope(mono: Float32Array, sr: number): { env: Float64Array; times: Float64Array } {
  const N = Math.max(16, Math.round(0.01 * sr)), hop = Math.max(4, Math.round(N / 4)), count = Math.max(0, Math.floor((mono.length - N) / hop) + 1);
  const env = new Float64Array(count), times = new Float64Array(count);
  let prev = 0;
  for (let f = 0; f < count; f++) {
    let e = 0; for (let i = f * hop; i < f * hop + N; i++) e += mono[i] * mono[i];
    const c = (e / N) ** 0.3;
    env[f] = Math.max(0, c - prev); prev = c; times[f] = (f * hop + N / 2) / sr;
  }
  return { env, times };
}

/** Finest grid loopTempo scores, s: below this the attacks' own spread (a sung consonant, a few ms of timing) makes any grid fit by chance. */
const MIN_GRID_SECONDS = 0.12;

/**
 * Tempo of a loop: a file cut to whole bars (as sample-pack loops are) starts on a downbeat and lasts a whole number of bars,
 * so its tempo is one of 60 n / duration for n = 4, 8, 16 ... beats (1, 2, 4 ... bars of 4/4). For each candidate, how well do
 * the attacks sit on its beat, eighth or sixteenth grid (not finer than 120 ms) counted from the first sample: the
 * energy-weighted mean of cos(2 pi t / P) over attackEnvelope (1 = every attack on the grid, about 0 = no relation). The best
 * candidate above LOOP_GRID_MIN wins; candidates that fit almost as well (the same grid at half or double tempo) are decided by
 * the same octave prior as estimateTempo. Null when no candidate fits: the file is not a loop, or not cut on the beat.
 * It finds the tempo where the autocorrelation cannot: a sparse part (a voice on off-beats, with rests) has few onsets and none
 * on the beat.
 */
export function loopTempo(mono: Float32Array, sr: number, o: TempoOptions = DEFAULT_TEMPO): LoopTempo | null {
  const dur = mono.length / sr, { env, times } = attackEnvelope(mono, sr);
  let total = 0; for (let i = 0; i < env.length; i++) total += env[i];
  if (!(total > 0)) return null;
  const score = (P: number) => { let s = 0; for (let i = 0; i < env.length; i++) s += env[i] * Math.cos((2 * Math.PI * times[i]) / P); return s / total; };
  const cands: LoopTempo[] = [];
  for (let n = 4; (60 * n) / dur <= o.maxBpm; n *= 2) {
    const bpm = (60 * n) / dur; if (bpm < o.minBpm) continue;
    const grids = [1, 2, 4].map((d) => 60 / bpm / d).filter((P) => P >= MIN_GRID_SECONDS);
    cands.push({ bpm, beats: n, score: Math.max(-1, ...grids.map(score)) });
  }
  const top = Math.max(-1, ...cands.map((c) => c.score));
  if (top < LOOP_GRID_MIN) return null;
  return cands.filter((c) => c.score >= top - 0.05).sort((a, b) => Math.abs(Math.log2(a.bpm / o.priorBpm)) - Math.abs(Math.log2(b.bpm / o.priorBpm)))[0];
}
