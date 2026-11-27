import { NOTE_NAMES, type KeyId } from './theory';

export interface ChordSpan {
  chord: string;
  start: number;
  end: number;
}

const templates: { name: string; vec: number[] }[] = [];
for (let r = 0; r < 12; r++) {
  const maj = new Array(12).fill(0);
  maj[r] = 1; maj[(r + 4) % 12] = 1; maj[(r + 7) % 12] = 1;
  templates.push({ name: NOTE_NAMES[r], vec: maj });
  const min = new Array(12).fill(0);
  min[r] = 1; min[(r + 3) % 12] = 1; min[(r + 7) % 12] = 1;
  templates.push({ name: NOTE_NAMES[r] + 'm', vec: min });
}

function cosine(a: ArrayLike<number>, b: number[]): number {
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += a[i] * b[i]; da += a[i] * a[i]; db += b[i] * b[i]; }
  return da === 0 || db === 0 ? 0 : n / Math.sqrt(da * db);
}

/**
 * Rough chord progression from per-frame chroma (bin 0 = C). Frames are averaged into windows of
 * `windowSeconds` and matched against major/minor triads; equal neighbours are merged.
 */
export function estimateChords(frames: ArrayLike<number>[], frameSeconds: number, windowSeconds = 1, minMatch = 0.6): ChordSpan[] {
  const per = Math.max(1, Math.round(windowSeconds / frameSeconds));
  const spans: ChordSpan[] = [];
  for (let i = 0; i < frames.length; i += per) {
    const acc = new Array(12).fill(0);
    const end = Math.min(frames.length, i + per);
    for (let f = i; f < end; f++) for (let k = 0; k < 12; k++) acc[k] += frames[f][k];
    let best = { name: 'N', s: 0 };
    for (const t of templates) {
      const s = cosine(acc, t.vec);
      if (s > best.s) best = { name: t.name, s };
    }
    const chord = best.s >= minMatch ? best.name : 'N';
    const start = i * frameSeconds, stop = end * frameSeconds;
    const last = spans[spans.length - 1];
    if (last && last.chord === chord) last.end = stop;
    else spans.push({ chord, start, end: stop });
  }
  return spans;
}

/** Distinct chord changes in order, "N" (no chord) removed, capped at `max`. */
export function progressionOf(spans: ChordSpan[], max = 8): string[] {
  const out: string[] = [];
  for (const s of spans) if (s.chord !== 'N' && out[out.length - 1] !== s.chord) out.push(s.chord);
  return out.slice(0, max);
}


/* ---------- Key-aware chord estimation (Viterbi) ---------- */

export interface KeyAwareChordOptions {
  /** Window over which chroma is averaged before matching, in seconds (about one bar at 120 BPM). */
  windowSeconds: number;
  /** Sharpness of the match: emission = exp(sharpness * cosine). */
  sharpness: number;
  /** Probability of staying on the same chord from one window to the next. */
  stay: number;
  /** Log-prior penalty for a chord that is not in the key's usual vocabulary. */
  offKeyPenalty: number;
  /** Windows whose best match is weaker than this are "N" (no chord). */
  minMatch: number;
}
/** Chosen with scripts/eval/chord-eval.ts (sharper matching, little stickiness); checked on a corpus the sweep never saw. */
export const DEFAULT_KEY_AWARE_CHORDS: KeyAwareChordOptions = { windowSeconds: 1, sharpness: 20, stay: 0.5, offKeyPenalty: 1, minMatch: 0.5 };

const triad = (root: number, minor: boolean) => { const v = new Array(12).fill(0); v[root] = 1; v[(root + (minor ? 3 : 4)) % 12] = 0.8; v[(root + 7) % 12] = 0.7; return v; };

/** Chords usual in a key: the diatonic triads plus the common borrowed ones (bVII, bIII, bVI, iv / IV). Returned as `${root}${m?}` ids. */
export function keyVocabulary(key: KeyId): Set<string> {
  const t = key.tonic, out = new Set<string>();
  const add = (semi: number, minor: boolean) => out.add(`${(t + semi) % 12}${minor ? 'm' : ''}`);
  if (key.mode === 'major') { [[0, false], [2, true], [4, true], [5, false], [7, false], [9, true], [10, false], [3, false], [8, false], [5, true]].forEach(([s, m]) => add(s as number, m as boolean)); }
  else { [[0, true], [3, false], [5, true], [7, true], [7, false], [8, false], [10, false], [2, false], [5, false]].forEach(([s, m]) => add(s as number, m as boolean)); }
  return out;
}

/** Chords over time, smoothed by a Viterbi pass that prefers the key's vocabulary and staying on a chord. */
export function estimateChordsInKey(frames: ArrayLike<number>[], frameSeconds: number, key: KeyId, o: Partial<KeyAwareChordOptions> = {}): ChordSpan[] {
  const opt = { ...DEFAULT_KEY_AWARE_CHORDS, ...o };
  const per = Math.max(1, Math.round(opt.windowSeconds / frameSeconds));
  const states: { name: string; id: string; v: number[] }[] = [];
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) states.push({ name: NOTE_NAMES[r] + (minor ? 'm' : ''), id: `${r}${minor ? 'm' : ''}`, v: triad(r, minor) });
  const vocab = keyVocabulary(key);
  const prior = states.map((s) => (vocab.has(s.id) ? 0 : -opt.offKeyPenalty));
  const S = states.length;

  const windows: { cos: number[]; silent: boolean; start: number; end: number }[] = [];
  for (let i = 0; i < frames.length; i += per) {
    const end = Math.min(frames.length, i + per);
    const acc = new Array(12).fill(0);
    for (let f = i; f < end; f++) for (let k = 0; k < 12; k++) acc[k] += frames[f][k];
    const silent = acc.every((x) => x === 0);
    windows.push({ cos: states.map((s) => cosine(acc, s.v)), silent, start: i * frameSeconds, end: end * frameSeconds });
  }
  if (!windows.length) return [];

  const stay = Math.log(opt.stay), move = Math.log((1 - opt.stay) / (S - 1));
  let score = states.map((_, j) => prior[j] + opt.sharpness * windows[0].cos[j]);
  const back: Int16Array[] = [];
  for (let t = 1; t < windows.length; t++) {
    const next = new Array(S).fill(-Infinity), from = new Int16Array(S);
    let bestPrev = 0;
    for (let j = 1; j < S; j++) if (score[j] > score[bestPrev]) bestPrev = j;
    for (let j = 0; j < S; j++) {
      const viaStay = score[j] + stay, viaMove = score[bestPrev] + move;
      const [base, src] = viaStay >= viaMove ? [viaStay, j] : [viaMove, bestPrev];
      next[j] = base + prior[j] + opt.sharpness * windows[t].cos[j]; from[j] = src;
    }
    score = next; back.push(from);
  }
  let state = 0;
  for (let j = 1; j < S; j++) if (score[j] > score[state]) state = j;
  const path = new Array<number>(windows.length);
  path[windows.length - 1] = state;
  for (let t = windows.length - 1; t > 0; t--) { state = back[t - 1][state]; path[t - 1] = state; }

  const spans: ChordSpan[] = [];
  windows.forEach((w, t) => {
    const chord = w.silent || w.cos[path[t]] < opt.minMatch ? 'N' : states[path[t]].name;
    const last = spans[spans.length - 1];
    if (last && last.chord === chord) last.end = w.end; else spans.push({ chord, start: w.start, end: w.end });
  });
  return spans;
}
