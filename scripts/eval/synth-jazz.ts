// Generator for a round of new synthetic music in the idioms the first corpus lacks: jazz (7th chords, ii-V-I, tritone substitution, blues with dominant
// tonic, modal vamps) and classical (harmonic minor with leading tone, secondary dominants, circle of fifths). Key and chords are known by construction.
import { SR, addNote, hz, rng } from './synth';

export type Q = 'maj' | 'min' | 'maj7' | 'm7' | '7' | 'm7b5' | 'dim7' | 'sus';
export const IV: Record<Q, number[]> = { maj: [0, 4, 7], min: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], sus: [0, 5, 7] };
/** Triad-level reading of a chord, how the real-set truth is written (dominant 7 -> major, m7 -> minor, m7b5 and dim7 -> no triad we can name). */
export const TRIAD: Record<Q, 'M' | 'm' | null> = { maj: 'M', min: 'm', maj7: 'M', m7: 'm', '7': 'M', m7b5: null, dim7: null, sus: null };

export interface Prog { id: string; idiom: 'jazz' | 'classical' | 'modal'; mode: 'major' | 'minor'; /** [semitones from tonic, quality], one per bar */ bars: [number, Q][]; note: string }
export const PROGS: Prog[] = [
  { id: 'ii-V-I', idiom: 'jazz', mode: 'major', bars: [[2, 'm7'], [7, '7'], [0, 'maj7'], [0, 'maj7']], note: 'Dm7 G7 Cmaj7' },
  { id: 'ii-V-i', idiom: 'jazz', mode: 'minor', bars: [[2, 'm7b5'], [7, '7'], [0, 'm7'], [0, 'm7']], note: 'Dm7b5 G7 Cm7' },
  { id: 'turnaround', idiom: 'jazz', mode: 'major', bars: [[0, 'maj7'], [9, 'm7'], [2, 'm7'], [7, '7']], note: 'Cmaj7 Am7 Dm7 G7' },
  { id: 'tritone-sub', idiom: 'jazz', mode: 'major', bars: [[2, 'm7'], [1, '7'], [0, 'maj7'], [0, 'maj7']], note: 'Dm7 Db7 Cmaj7' },
  { id: 'blues', idiom: 'jazz', mode: 'major', bars: [[0, '7'], [5, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [7, '7']], note: 'C7 F7 C7 C7 F7 F7 C7 G7 (dominant tonic)' },
  { id: 'minor-blues', idiom: 'jazz', mode: 'minor', bars: [[0, 'm7'], [0, 'm7'], [5, 'm7'], [5, 'm7'], [7, '7'], [7, '7'], [0, 'm7'], [0, 'm7']], note: 'Cm7 Cm7 Fm7 Fm7 G7 G7 Cm7' },
  { id: 'dorian-vamp', idiom: 'modal', mode: 'minor', bars: [[0, 'm7'], [0, 'm7'], [5, '7'], [0, 'm7']], note: 'Cm7 Cm7 F7 Cm7 (C dorian)' },
  { id: 'mixolydian-vamp', idiom: 'modal', mode: 'major', bars: [[0, 'maj'], [0, 'maj'], [10, 'maj'], [0, 'maj']], note: 'C C Bb C (C mixolydian)' },
  { id: 'harmonic-minor', idiom: 'classical', mode: 'minor', bars: [[0, 'min'], [5, 'min'], [7, 'maj'], [0, 'min']], note: 'Cm Fm G Cm (leading tone)' },
  { id: 'secondary-dom', idiom: 'classical', mode: 'major', bars: [[0, 'maj'], [2, '7'], [7, 'maj'], [0, 'maj']], note: 'C D7 G C (V/V)' },
  { id: 'circle-fifths', idiom: 'classical', mode: 'minor', bars: [[0, 'min'], [5, 'min'], [10, 'maj'], [3, 'maj'], [8, 'maj'], [2, 'dim7'], [7, 'maj'], [0, 'min']], note: 'Am Dm G C F Bdim E Am' },
];

export function clip(p: Prog, tonic: number, seed: number, seconds: number, detune: number) {
  const rand = rng(seed), out = new Float32Array(Math.round(seconds * SR));
  const bar = 60 / (90 + Math.round(rand() * 40)) * 4, root = 48 + tonic;
  const scale = (p.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : p.idiom === 'classical' ? [0, 2, 3, 5, 7, 8, 11] : [0, 2, 3, 5, 7, 9, 10]);
  const bars = Math.floor(seconds / bar);
  for (let b = 0; b < bars; b++) {
    const [off, q] = p.bars[b % p.bars.length], t0 = Math.round(b * bar * SR), r = root + off;
    // rootless shell voicing (3rd, 5th, 7th): in jazz the bass carries the root
    const tones = p.idiom === 'jazz' ? IV[q].slice(1).map((i) => r + i + (i < 4 ? 12 : 0)) : IV[q].map((i) => r + i);
    for (const m of tones) addNote(out, t0, bar * 0.95, hz(m, detune), 0.14, 'piano');
    // bass: root on 1, fifth or approach on 3 (walking in jazz)
    addNote(out, t0, bar / 4, hz(r - 24, detune), 0.3, 'piano');
    // walking bass: a chord tone (the third follows the chord's quality: a bassist never plays a major third over a minor chord) or the fifth
    const third = IV[q][1], walk = p.idiom === 'jazz' ? [IV[q][2], third, 7][Math.floor(rand() * 3)] : 7;
    addNote(out, t0 + Math.round(bar * SR / 2), bar / 4, hz(r - 24 + walk, detune), 0.22, 'piano');
    // melody: stepwise in the key's scale, landing on the tonic at each cycle start
    for (let k = 0; k < 4; k++) {
      if (rand() < 0.3) continue;
      const deg = Math.floor(rand() * 8), m = root + 12 + scale[deg % 7] + 12 * Math.floor(deg / 7);
      addNote(out, t0 + Math.round((k * bar * SR) / 4), bar / 5, hz(m, detune), 0.12, 'piano');
    }
    if (b % p.bars.length === 0) addNote(out, t0, bar / 2, hz(root + 12, detune), 0.14, 'piano');
    for (let i = 0; i < 0.04 * SR; i++) out[t0 + i] += 0.05 * (rand() * 2 - 1) * Math.exp(-i / (0.01 * SR)); // ride tick
  }
  let peak = 0; for (let i = 0; i < out.length; i++) { out[i] += 0.002 * (rand() * 2 - 1); peak = Math.max(peak, Math.abs(out[i])); }
  const g = 0.8 / (peak || 1); for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}


/** Bar length of a clip made by `clip(p, tonic, seed, ...)`: the first random draw of its generator sets the tempo. */
export const barSecondsOf = (seed: number) => (60 / (90 + Math.round(rng(seed)() * 40))) * 4;
