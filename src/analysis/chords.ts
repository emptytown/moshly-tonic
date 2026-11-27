import { NOTE_NAMES } from './theory';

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
