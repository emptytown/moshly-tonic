import { CALIBRATION, FAMILY_CALIBRATION, confidenceOf, type Calibration } from './calibration';
import { CONFORMAL_LEVEL, CONFORMAL_Q, predictionSet } from './conformal';
import { normalise } from './pitch';
import { FUNCTION_LAMBDA, functionScore, type Step } from './function';
import { KeyId, Mode, NOTE_NAMES, Relation, keyName, relationBetween, relativeOf } from './theory';

/** Key profiles, C-rooted. Temperley (2005) and Krumhansl-Kessler (1982). */
const PROFILES = {
  temperley: { major: [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0], minor: [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0] },
  krumhansl: { major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] },
} as const;
export type ProfileName = keyof typeof PROFILES;

export interface KeyOptions {
  profiles: ProfileName[];
  /** Weight of the low-register chroma added to the overall chroma (0 = ignore it). */
  bassWeight: number;
  /** Power applied to each pitch-class value before correlating (1 = none, 0.5 = square root) to tame one loud note. */
  compress: number;
  calibration?: Calibration;
  familyCalibration?: Calibration;
  /** Conformal quantile for the prediction set (see conformal.ts). */
  conformalQ?: number;
  /** One conformal quantile per mode of the top key (Mondrian); used instead of `conformalQ` when given. */
  conformalQByMode?: { major: number; minor: number };
  /** Softmax temperature for `score` (the probability of each key). */
  scoreTemperature?: number;
  /** Extra correlation a minor key gains when its raised seventh (the leading tone of harmonic minor, absent from the relative
   * major) stands above the other notes foreign to both: the cue Piston and Schoenberg call the tonal obligation of the leading
   * tone. 0 = off. */
  leadingTone?: number;
}
/** Chosen with scripts/eval/lab.ts on the synthetic corpus: the profile ensemble is as accurate as the best single profile and depends less on one model. */
export const DEFAULT_KEY_OPTIONS: KeyOptions = { profiles: ['temperley', 'krumhansl'], bassWeight: 0.25, compress: 1 };

/** Below this estimated probability of being right, the key is reported as "ambiguous". */
export const CLEAR_CONFIDENCE = 0.6;
/** Used when there are too few windows to measure agreement; deliberately middling. */
export const NEUTRAL_AGREEMENT = 0.5;

export interface KeyCandidate {
  key: string;
  tonic: number;
  mode: Mode;
  /** Mean Pearson correlation with the key profiles, -1..1. */
  correlation: number;
  /** Softmax share over all 24 keys, sums to 1. */
  score: number;
  relationToTop: Relation;
}

export interface KeyResult {
  candidates: KeyCandidate[];
  /** Correlation gap between the first and second candidate. */
  margin: number;
  /** "clear" only when the estimated chance of being right is at least CLEAR_CONFIDENCE. */
  verdict: 'clear' | 'ambiguous';
  /** Estimated probability that the first candidate is exactly right, 0..1. */
  confidence: number;
  /** The winner and its relative key share the same notes. `confidence` here is the chance the key is one of the two. */
  family: { keys: [string, string]; confidence: number; margin: number };
  /** Share of ~5 s windows whose own best key matches the overall best key; null when there were no windows. */
  agreement: number | null;
  /** Recording tuning relative to A = 440 Hz, in cents; null when not measured. */
  tuningCents: number | null;
  /** Present when the order of the chords overruled the notes: the key the notes alone preferred. */
  function?: { notesPrefer: string };
  /** The key over time when the region modulates (more than one section); absent otherwise. */
  sections?: KeySection[];
  /** Smallest set of keys that holds the true key with probability `level` (conformal); size 1 means decisive. */
  set: { keys: string[]; level: number };
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((p, q) => p + q, 0) / n, mb = b.reduce((p, q) => p + q, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}
const rotate = (p: readonly number[], by: number) => p.map((_, i) => p[(i - by + 12) % 12]);

/** All 24 keys ranked best first by mean profile correlation of the (bass-weighted) pitch-class vector. */
export function rankKeys(chroma: ArrayLike<number>, bass: ArrayLike<number> | undefined, o: KeyOptions = DEFAULT_KEY_OPTIONS): { id: KeyId; r: number }[] {
  const shape = (c: ArrayLike<number>) => normalise(Array.from(c, (x) => Math.max(0, x) ** o.compress));
  let v = shape(chroma);
  if (bass && o.bassWeight > 0) { const b = shape(bass); if (b.some((x) => x > 0)) v = v.map((x, i) => x + o.bassWeight * b[i]); }
  const out: { id: KeyId; r: number }[] = [];
  for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as Mode[]) {
    let r = o.profiles.reduce((s, p) => s + pearson(v, rotate(PROFILES[p][mode], t)), 0) / o.profiles.length;
    if (mode === 'minor' && o.leadingTone) {
      // how far the leading tone stands above the foreign notes, in units of the mean pitch-class level (sparse windows, where
      // every note is near zero, earn nothing)
      const foreign = [1, 4, 6, 9].reduce((a, d) => a + v[(t + d) % 12], 0) / 4, lt = v[(t + 11) % 12], mean = v.reduce((a, b) => a + b, 0) / 12;
      // Gate (the bass cue): the leading tone only counts when the bass leans to this minor tonic rather than to the relative major's.
      // A B natural in E-flat major usually comes from V7/vi over a bass that still favours E-flat; in C-sharp minor the bass sits on
      // C-sharp and G-sharp far more than on E.
      const bassOk = !bass || bass[t] >= bass[(t + 3) % 12];
      if (mean > 0 && bassOk) r += o.leadingTone * Math.max(0, Math.min(1, (lt - foreign) / mean));
    }
    out.push({ id: { tonic: t, mode }, r });
  }
  return out.sort((a, b) => b.r - a.r);
}

export interface KeyEvidence {
  /** Low-register chroma over the whole region. */
  bass?: ArrayLike<number>;
  /** Per-window chroma (about 5 s each) and, optionally, their bass chroma. */
  windows?: ArrayLike<number>[];
  bassWindows?: ArrayLike<number>[];
  tuningCents?: number;
  /** The chords over time, key-free (see function.ts). When given, the order of the chords can change which key leads. */
  steps?: Step[];
}

/** Temperature that makes `score` a calibrated probability (fitted by scripts/eval/calibrate-scores.ts: NLL of the true key 0.52 -> 0.38 on a fresh synthetic corpus, 0.47 -> 0.22 on real songs). */
export const SCORE_TEMPERATURE = 0.05;

/** When the order of the chords and the notes disagree about the key, the answer is a toss-up: never more sure than this. */
export const DISAGREEMENT_CAP = 0.5;

/** Rank the 24 keys for a 12-bin pitch-class profile (bin 0 = C) and return the best `top`. */
export function estimateKey(chroma: ArrayLike<number>, top = 5, ev: KeyEvidence = {}, o: KeyOptions = DEFAULT_KEY_OPTIONS): KeyResult {
  const all = rankKeys(chroma, ev.bass, o);
  const notesBest = all[0].id;
  const T = o.scoreTemperature ?? SCORE_TEMPERATURE, rTop = all[0].r;
  const exps = all.map((x) => Math.exp((x.r - rTop) / T));
  const sum = exps.reduce((p, q) => p + q, 0);
  // Harmonic function: the key the chords behave in (V -> I, ii -> V ...) can outrank the one the notes prefer.
  let lead = 0;
  if (ev.steps && ev.steps.length > 1) {
    let bv = -Infinity;
    all.forEach((x, i) => { const v = x.r + FUNCTION_LAMBDA * functionScore(ev.steps!, x.id); if (v > bv) { bv = v; lead = i; } });
  }
  const best = all[lead].id, disagree = lead !== 0;
  const order = [lead, ...all.map((_, i) => i).filter((i) => i !== lead)];
  const candidates: KeyCandidate[] = order.slice(0, top).map((i) => ({
    key: keyName(all[i].id), tonic: all[i].id.tonic, mode: all[i].id.mode, correlation: all[i].r, score: exps[i] / sum, relationToTop: relationBetween(best, all[i].id),
  }));
  const margin = disagree ? 0 : all[0].r - all[1].r;
  let agreement: number | null = null;
  if (ev.windows && ev.windows.length > 1) {
    const hits = ev.windows.filter((w, i) => { const r = rankKeys(w, ev.bassWindows?.[i], o)[0].id; return r.tonic === best.tonic && r.mode === best.mode; }).length;
    agreement = hits / ev.windows.length;
  }
  const agr = agreement ?? NEUTRAL_AGREEMENT;
  const strength = Math.max(0, all[lead].r);
  const chromaConfidence = confidenceOf({ margin: all[0].r - all[1].r, strength, agreement: agr }, o.calibration ?? CALIBRATION);
  const confidence = disagree ? Math.min(chromaConfidence, DISAGREEMENT_CAP) : chromaConfidence;
  const rel = relativeOf(best);
  const rRel = all.find((x) => x.id.tonic === rel.tonic && x.id.mode === rel.mode)!.r;
  const rOther = all.find((x) => !(x.id.tonic === best.tonic && x.id.mode === best.mode) && !(x.id.tonic === rel.tonic && x.id.mode === rel.mode))!.r;
  const familyMargin = Math.max(all[lead].r, rRel) - rOther;
  const familyConfidence = confidenceOf({ margin: familyMargin, strength, agreement: agr }, o.familyCalibration ?? FAMILY_CALIBRATION);
  return {
    set: { keys: [...new Set([...(disagree ? [keyName(best)] : []), ...predictionSet(all, o.conformalQByMode ? o.conformalQByMode[all[lead].id.mode] : o.conformalQ ?? CONFORMAL_Q.hpcp).map((x) => keyName(x.id))])], level: CONFORMAL_LEVEL },
    candidates, margin, verdict: confidence >= CLEAR_CONFIDENCE ? 'clear' : 'ambiguous', confidence, agreement, ...(disagree ? { function: { notesPrefer: keyName(notesBest) } } : {}), tuningCents: ev.tuningCents ?? null,
    family: { keys: [keyName(best), keyName(rel)], confidence: Math.max(familyConfidence, confidence), margin: familyMargin },
  };
}

export const tonicName = (pc: number) => NOTE_NAMES[pc];

/* ---------- Key over time (modulations) ---------- */

export interface KeySection { key: string; tonic: number; mode: Mode; start: number; end: number }
export interface KeyPathOptions {
  /** Chance of staying in the same key from one window to the next. A modulation must be worth -log(1 - stay) of evidence. */
  stay: number;
  /** Softmax temperature turning profile correlations into evidence. */
  temperature: number;
  /** Sections shorter than this (seconds) are merged into a neighbour: a passing chord is not a modulation. */
  minSeconds: number;
  /** A section in a key whose tonic chord belongs to the surrounding key (V, IV, ii, vi ...), between two sections of that key and
   * no longer than this (seconds), is a region of it (Schoenberg's monotonality), not a modulation. 0 turns the rule off. */
  regionSeconds: number;
  /** Share of a section's windows whose strongest bass note is the same for that note to count as a pedal. A section standing on
   * the dominant of the key that follows it is a preparation of that key, not a key of its own. 1 turns the rule off. */
  pedalShare: number;
  /** How fast a modulation's prior falls with distance on the circle of fifths (key signatures apart; relatives are 0 apart):
   * a move d > 1 signatures away costs fifthsDecay * (d - 1) more log-evidence (after Noland and Sandler 2006). 0 = flat. */
  fifthsDecay: number;
}
export const DEFAULT_KEY_PATH: KeyPathOptions = { stay: 0.99, temperature: 0.05, minSeconds: 20, regionSeconds: 90, pedalShare: 0.5, fifthsDecay: 0 };

/** Key signatures apart on the circle of fifths (0..6); a minor key counts as its relative major. */
export function fifthsApart(a: KeyId, b: KeyId): number {
  const sig = (k: KeyId) => (((k.mode === 'major' ? k.tonic : (k.tonic + 3) % 12) * 7) % 12);
  const d = Math.abs(sig(a) - sig(b)) % 12;
  return Math.min(d, 12 - d);
}

/** Does the tonic chord of `k` belong to key `home` (a diatonic triad of its major, or harmonic minor for V)? */
function inKey(k: KeyId, home: KeyId): boolean {
  const d = (k.tonic - home.tonic + 12) % 12;
  if (d === 0) return false;
  const triads: Record<number, Mode[]> = home.mode === 'major' ? { 2: ['minor'], 4: ['minor'], 5: ['major'], 7: ['major'], 9: ['minor'] } : { 3: ['major'], 5: ['minor'], 7: ['major', 'minor'], 8: ['major'], 10: ['major'] };
  return (triads[d] ?? []).includes(k.mode);
}

/**
 * The key as it moves through a piece: a Viterbi path over the 24 keys, one step per window, where each window's evidence is its
 * own profile ranking. A high `stay` means a piece is assumed to keep its key unless several windows in a row say otherwise
 * (modulations are rare and last). Returns one section when the piece does not modulate.
 */
export function keyPath(windows: ArrayLike<number>[], windowSeconds: number, bassWindows?: ArrayLike<number>[], o: KeyOptions = DEFAULT_KEY_OPTIONS, p: Partial<KeyPathOptions> = {}): KeySection[] {
  const opt = { ...DEFAULT_KEY_PATH, ...p };
  const T = windows.length; if (!T) return [];
  const ids: KeyId[] = []; for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor'] as Mode[]) ids.push({ tonic: t, mode });
  const idx = (k: KeyId) => k.tonic * 2 + (k.mode === 'major' ? 0 : 1);
  const emit = windows.map((w, i) => {
    const e = new Array(24).fill(-Infinity), r = rankKeys(w, bassWindows?.[i], o);
    if (!Array.from(w).some((x) => x > 0)) return new Array(24).fill(0); // silent window: no evidence
    const m = Math.max(...r.map((x) => x.r));
    let z = 0; for (const x of r) z += Math.exp((x.r - m) / opt.temperature);
    for (const x of r) e[idx(x.id)] = (x.r - m) / opt.temperature - Math.log(z);
    return e;
  });
  // transition log-probabilities: stay, or move with a weight that falls with distance on the circle of fifths
  const trans = ids.map((a, i) => {
    // near moves keep the flat cost (1 - stay) / 23; each step further on the circle costs exp(-fifthsDecay) more
    return ids.map((b, j) => (i === j ? Math.log(opt.stay) : Math.log((1 - opt.stay) / 23) - opt.fifthsDecay * Math.max(0, fifthsApart(a, b) - 1)));
  });
  let score = emit[0].slice(); const back: Int8Array[] = [];
  for (let t = 1; t < T; t++) {
    const next = new Array(24), from = new Int8Array(24);
    for (let j = 0; j < 24; j++) {
      let bi = 0, bv = -Infinity;
      for (let i = 0; i < 24; i++) { const v = score[i] + trans[i][j]; if (v > bv) { bv = v; bi = i; } }
      next[j] = bv + emit[t][j]; from[j] = bi;
    }
    score = next; back.push(from);
  }
  let s = 0; for (let j = 1; j < 24; j++) if (score[j] > score[s]) s = j;
  const path = new Array<number>(T); path[T - 1] = s;
  for (let t = T - 1; t > 0; t--) { s = back[t - 1][s]; path[t - 1] = s; }
  let sections: KeySection[] = [];
  path.forEach((j, t) => { const k = ids[j], last = sections[sections.length - 1]; if (last && last.tonic === k.tonic && last.mode === k.mode) last.end = (t + 1) * windowSeconds; else sections.push({ key: keyName(k), tonic: k.tonic, mode: k.mode, start: t * windowSeconds, end: (t + 1) * windowSeconds }); });
  // A move between relative keys keeps the same seven notes: that is a shift of emphasis, which profiles cannot judge reliably
  // (see docs/key-confidence-theory.md), not a modulation. Such neighbours are joined under the longer one's key.
  const sameNotes = (a: KeySection, b: KeySection) => { const r = relativeOf(a); return r.tonic === b.tonic && r.mode === b.mode; };
  for (let i = 1; i < sections.length; i++) if (sameNotes(sections[i - 1], sections[i])) {
    const [a, b] = [sections[i - 1], sections[i]], keep = a.end - a.start >= b.end - b.start ? a : b;
    sections.splice(i - 1, 2, { ...keep, start: a.start, end: b.end }); i--;
  }
  // merge sections that are too short into the longer neighbour
  for (let changed = true; changed && sections.length > 1;) {
    changed = false;
    const i = sections.findIndex((x) => x.end - x.start < opt.minSeconds);
    if (i < 0) break;
    const prev = sections[i - 1], next = sections[i + 1];
    const into = !prev ? next : !next ? prev : prev.end - prev.start >= next.end - next.start ? prev : next;
    into.start = Math.min(into.start, sections[i].start); into.end = Math.max(into.end, sections[i].end);
    sections.splice(i, 1);
    sections = sections.reduce<KeySection[]>((acc, x) => { const l = acc[acc.length - 1]; if (l && l.key === x.key) l.end = x.end; else acc.push({ ...x }); return acc; }, []);
    changed = true;
  }
  const join = (xs: KeySection[]) => xs.reduce<KeySection[]>((acc, x) => { const l = acc[acc.length - 1]; if (l && l.key === x.key) l.end = x.end; else acc.push({ ...x }); return acc; }, []);
  // Standing on the dominant (Caplin; Aldwell and Schachter's dominant pedal): a section whose bass keeps one note that is the
  // dominant of the next section's key prepares that key. Its upper harmony (V7, viio7/V, cadential 6-4) looks like the key of the
  // pedal note, which is why the profiles name it; the ear hears the expectation of the tonic that follows.
  if (opt.pedalShare < 1 && bassWindows) {
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = sections[i], next = sections[i + 1], count = new Array(12).fill(0);
      let n = 0;
      for (let t = Math.round(a.start / windowSeconds); t < Math.round(a.end / windowSeconds) && t < bassWindows.length; t++) {
        const b = bassWindows[t]; let m = 0; for (let k = 1; k < 12; k++) if (b[k] > b[m]) m = k;
        if (b[m] > 0) { count[m]++; n++; }
      }
      let p = 0; for (let k = 1; k < 12; k++) if (count[k] > count[p]) p = k;
      if (n > 0 && count[p] / n >= opt.pedalShare && p === (next.tonic + 7) % 12) a.key = next.key, a.tonic = next.tonic, a.mode = next.mode;
    }
    sections = join(sections);
  }
  // Monotonality (Schoenberg, Structural Functions of Harmony): a short excursion to a key whose tonic chord is in the home key, with
  // the home key on both sides, is a region of it.
  if (opt.regionSeconds > 0) {
    for (let i = 1; i + 1 < sections.length; i++) {
      const [a, b, c] = [sections[i - 1], sections[i], sections[i + 1]];
      if (a.key === c.key && b.end - b.start <= opt.regionSeconds && inKey(b, a)) { sections.splice(i - 1, 3, { ...a, end: c.end }); i = 0; }
    }
  }
  return sections;
}
