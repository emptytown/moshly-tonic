/**
 * Harmonic function: which key do the chords *behave* as if they were in?
 *
 * A pitch-class histogram cannot tell C major from G major in "C D7 G C": the notes C D E F# G A B belong to G major. The order of
 * the chords can: D7 -> G is a dominant resolving down a fifth, and the piece ends on C after G (V -> I). Classical theory (Rameau's
 * fundamental bass; Riemann's functions) and jazz practice (ii-V-I) both say the tonic is where the harmony comes to rest, so
 * root motion by falling fifths into a candidate tonic is evidence for it, and a chord that behaves as the tonic's dominant is
 * evidence for the tonic a fifth below it.
 *
 * The grammar below is theory, written by hand, not learned from recordings: a handful of weights for the textbook progressions.
 */
import type { ChordSpan } from './chords';
import { NOTE_NAMES, type KeyId } from './theory';

/** A chord reduced to what the grammar needs. */
export interface Step { root: number; minor: boolean; seconds: number }

/** Chord symbols from `estimateChords*` ("C", "C♯m", "N") to steps; "N" is dropped and neighbours that repeat are merged. */
export function stepsOf(spans: ChordSpan[]): Step[] {
  const out: Step[] = [];
  for (const s of spans) {
    if (s.chord === 'N') continue;
    const minor = s.chord.endsWith('m'), root = NOTE_NAMES.indexOf((minor ? s.chord.slice(0, -1) : s.chord) as (typeof NOTE_NAMES)[number]);
    if (root < 0) continue;
    const last = out[out.length - 1];
    if (last && last.root === root && last.minor === minor) last.seconds += s.end - s.start; else out.push({ root, minor, seconds: s.end - s.start });
  }
  return out;
}

export interface FunctionWeights {
  /** Dominant -> tonic (root falls a fifth onto the tonic; the dominant is major, or minor in a minor key as a v). */
  authentic: number;
  /** Subdominant -> tonic (root falls a fourth, IV -> I / iv -> i). */
  plagal: number;
  /** Any other chord that lands on the tonic. */
  arrival: number;
  /** Predominant -> dominant (ii -> V, iv -> V, also IV -> V). */
  predominant: number;
  /** Dominant -> submediant (V -> vi, the deceptive cadence). */
  deceptive: number;
  /** Each chord of the key's own vocabulary gains this per second share; off-key chords lose it. */
  inKey: number;
  /** Share of the time spent on the tonic chord. */
  tonicShare: number;
}
/** Chosen with scripts/eval/function-lab.ts on the first synthetic corpus and checked on the jazz/classical corpus and on real songs. */
export const DEFAULT_FUNCTION_WEIGHTS: FunctionWeights = { authentic: 1, plagal: 0.4, arrival: 0.15, predominant: 0.4, deceptive: 0.2, inKey: 0.5, tonicShare: 0.5 };

/**
 * How much the function score counts next to the profile correlation r (-1..1) when picking the winner. Chosen with
 * scripts/eval/function-lab.ts: at 0.1 no data set got worse for either engine (basic synthetic corpus, jazz/classical corpus, real
 * songs); from 0.2 the own engine lost a real song.
 */
export const FUNCTION_LAMBDA = 0.1;

const mod = (n: number) => ((n % 12) + 12) % 12;
/** Chords usual in the key (diatonic and common borrowings). Same set as chords.ts keyVocabulary, as `${degree}${m?}`. */
function degreeVocab(mode: KeyId['mode']): Set<string> {
  const v = mode === 'major' ? [[0, 0], [2, 1], [4, 1], [5, 0], [7, 0], [9, 1], [10, 0], [3, 0], [8, 0], [5, 1]] : [[0, 1], [3, 0], [5, 1], [7, 1], [7, 0], [8, 0], [10, 0], [2, 0], [5, 0]];
  return new Set(v.map(([d, m]) => `${d}${m ? 'm' : ''}`));
}

/** How well the chord order fits the key, per second-weighted step; roughly -1 .. +1.5. 0 when there are no chords. */
export function functionScore(steps: Step[], key: KeyId, w: FunctionWeights = DEFAULT_FUNCTION_WEIGHTS): number {
  if (steps.length === 0) return 0;
  const vocab = degreeVocab(key.mode);
  const tonicMinor = key.mode === 'minor';
  const deg = (s: Step) => mod(s.root - key.tonic);
  const isTonic = (s: Step) => deg(s) === 0 && s.minor === tonicMinor;
  const isDominant = (s: Step) => deg(s) === 7 && (!s.minor || tonicMinor);
  let total = 0, secs = 0, tonicSecs = 0, inKey = 0, cadence = 0;
  for (const s of steps) { secs += s.seconds; if (isTonic(s)) tonicSecs += s.seconds; inKey += vocab.has(`${deg(s)}${s.minor ? 'm' : ''}`) ? s.seconds : -s.seconds; }
  for (let i = 0; i + 1 < steps.length; i++) {
    const a = steps[i], b = steps[i + 1];
    if (isTonic(b)) {
      if (isDominant(a)) cadence += w.authentic;
      else if (deg(a) === 5) cadence += w.plagal;
      else cadence += w.arrival;
    } else if (isDominant(b) && (deg(a) === 2 || deg(a) === 5)) cadence += w.predominant;
    else if (isDominant(a) && deg(b) === (tonicMinor ? 8 : 9)) cadence += w.deceptive;
  }
  total = cadence / Math.max(1, steps.length - 1) + (w.inKey * inKey) / secs + (w.tonicShare * tonicSecs) / secs;
  return total;
}
