import { describe, expect, it } from 'vitest';
import { trackNotes } from '../../src/mcore/core/bass';

const SR = 44100;
/** A bass played into a phone: stiff-string partials 1..12, a steep 4th-order low-cut at `cut` Hz (the fundamental is mostly gone), noise. */
function phoneBassRun(midis: number[], each: number, cut: number) {
  const x = new Float32Array(Math.round(SR * each * midis.length));
  midis.forEach((m, k) => {
    const f0 = 440 * 2 ** ((m - 69) / 12), off = Math.round(k * each * SR), n = Math.round(each * SR);
    for (let h = 1; h <= 12; h++) {
      const f = f0 * h * Math.sqrt(1 + 3e-4 * h * h); if (f > 8000) break;
      const r = f / cut, hp2 = (r * r) / Math.sqrt((1 - r * r) ** 2 + 2 * r * r), a = (0.3 / h) * hp2 * hp2;
      for (let i = 0; i < n; i++) x[off + i] += a * Math.sin((2 * Math.PI * f * i) / SR) * Math.exp(-i / SR / (1.2 / (1 + 0.1 * h)));
    }
  });
  let s = 9; for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] += 0.003 * (s / 2147483647 - 0.5); }
  return x;
}

describe('notes in Hz (a tuner\'s view)', () => {
  it('names every note of a chromatic run on the low strings of a 5-string bass, B0 to A2, through a phone low-cut at 120 Hz', () => {
    const run = Array.from({ length: 23 }, (_, i) => 23 + i); // B0 .. A2
    const ev = trackNotes(phoneBassRun(run, 0.6, 120), SR, { maxHz: 400 });
    const names = ev.filter((e) => e.end - e.start > 0.2).map((e) => e.note);
    expect(names).toEqual(['B0', 'C1', 'C♯1', 'D1', 'E♭1', 'E1', 'F1', 'F♯1', 'G1', 'A♭1', 'A1', 'B♭1', 'B1', 'C2', 'C♯2', 'D2', 'E♭2', 'E2', 'F2', 'F♯2', 'G2', 'A♭2', 'A2']);
  });
  it('reports E1 at 41.2 Hz within a few cents even with no fundamental at all', () => {
    const e1 = trackNotes(phoneBassRun([28], 1.5, 200), SR, { maxHz: 400 }).find((e) => e.note === 'E1')!;
    expect(e1).toBeDefined();
    expect(Math.abs(e1.hz - 41.2)).toBeLessThan(0.5);
    expect(Math.abs(e1.cents)).toBeLessThan(20); // stiff strings pull the period a little sharp
  });
  it('says nothing for silence', () => { expect(trackNotes(new Float32Array(SR * 2), SR)).toEqual([]); });
});
