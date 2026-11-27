import { NOTE_NAMES, type KeyId } from '../../src/analysis/theory';

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parses "A minor", "Am", "F# major", "Bb", "C♯ min". Returns null when it cannot tell. */
export function parseKey(text: string): KeyId | null {
  const m = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(major|maj|minor|min|m|M)?\s*$/.exec(text.trim());
  if (!m) return null;
  let tonic = PC[m[1].toUpperCase()];
  if (m[2] === '#' || m[2] === '♯') tonic += 1;
  if (m[2] === 'b' || m[2] === '♭') tonic -= 1;
  const mode = m[3] && /^(minor|min|m)$/.test(m[3]) && m[3] !== 'M' ? 'minor' : 'major';
  return { tonic: (tonic + 12) % 12, mode };
}

/** MIREX weighted key score: exact 1, perfect fifth 0.5, relative 0.3, parallel 0.2, else 0. */
export function mirexScore(truth: KeyId, guess: KeyId): number {
  if (truth.tonic === guess.tonic && truth.mode === guess.mode) return 1;
  const d = (guess.tonic - truth.tonic + 12) % 12;
  if (truth.mode === guess.mode && (d === 7 || d === 5)) return 0.5;
  const relTonic = truth.mode === 'major' ? (truth.tonic + 9) % 12 : (truth.tonic + 3) % 12;
  if (guess.mode !== truth.mode && guess.tonic === relTonic) return 0.3;
  if (guess.tonic === truth.tonic && guess.mode !== truth.mode) return 0.2;
  return 0;
}

export const label = (k: KeyId) => `${NOTE_NAMES[k.tonic]} ${k.mode}`;
