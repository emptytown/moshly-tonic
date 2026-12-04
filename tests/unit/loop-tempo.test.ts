import { describe, expect, it } from 'vitest';
import { loopTempo } from '../../src/mcore/core/tempo';

const sr = 22050;
/** Short sung-like notes (a tone with a fast attack) at the given times, in a file of `seconds`. */
function notes(times: number[], seconds: number) {
  const x = new Float32Array(Math.round(seconds * sr));
  times.forEach((t0, k) => {
    const f = [262, 349, 392, 294, 233][k % 5];
    for (let i = 0; i < 0.25 * sr; i++) { const j = Math.round(t0 * sr) + i; if (j < x.length) x[j] += 0.5 * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (0.08 * sr)); }
  });
  return x;
}

describe('loopTempo (a file cut to whole bars)', () => {
  // 2 bars at 90 BPM (5.333 s); the voice enters on off-beats and sixteenths, with rests, never on the beat
  const beat = 60 / 90, times = [0.5, 1.25, 1.5, 2.25, 3.0 + 1 / 6, 3.5, 4.25, 4.5, 4.75].map((b) => b * beat);
  const loop = notes(times, 8 * beat);
  it('finds 90 BPM from the length and the grid from the first sample', () => {
    const r = loopTempo(loop, sr)!;
    expect(r).not.toBeNull();
    expect(r.bpm).toBeCloseTo(90, 3);
    expect(r.beats).toBe(8);
  });
  it('refuses the same notes when the file does not start on the grid', () => {
    const shifted = notes(times.map((t) => t + 0.11), 8 * beat);
    expect(loopTempo(shifted, sr)).toBeNull();
  });
  it('noise is not a loop', () => {
    let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const n = Float32Array.from({ length: Math.round(8 * beat * sr) }, () => rnd() * (1 + Math.sin(rnd())));
    expect(loopTempo(n, sr)).toBeNull();
  });
});
