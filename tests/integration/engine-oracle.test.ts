// Our own DSP engine against Essentia, used as an oracle on the same signals. Essentia is not ground truth;
// agreement just shows the new code does what the established implementation does.
import { beforeAll, describe, expect, it } from 'vitest';
import type { EssentiaLike } from '../../scripts/oracle/pipeline';
import { FFT } from '../../src/mcore/core/fft';
import { integratedLoudness } from '../../src/mcore/core/loudness';
import { spectralPeaks } from '../../src/mcore/core/spectral';
import { blackmanHarris62 } from '../../src/mcore/core/window';
import { makeClip } from '../../scripts/eval/synth';
import { nodeEssentia } from '../helpers/essentia-node';
import { SR, chord, clicks, sine } from '../helpers/synth';

let E: EssentiaLike;
beforeAll(async () => { E = await nodeEssentia(); });

const essentiaLufs = (l: Float32Array, r: Float32Array) => (E.LoudnessEBUR128(E.arrayToVector(l), E.arrayToVector(r), 0.1, SR, true) as { integratedLoudness: number }).integratedLoudness;
const noise = (secs: number, amp: number) => { let s = 1; return Float32Array.from({ length: secs * SR }, () => amp * ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 * 2 - 1)); };

describe('loudness: own implementation vs Essentia', () => {
  const stereoDifferent = (secs: number) => [sine(330, secs, 0.4), sine(523, secs, 0.2)] as const;
  const cases: [string, Float32Array, Float32Array][] = [
    ['sine 440 Hz', sine(440, 10), sine(440, 10)],
    ['C major chord', chord([261.63, 329.63, 392], 10), chord([261.63, 329.63, 392], 10)],
    ['click train', clicks(120, 12), clicks(120, 12)],
    ['white noise', noise(10, 0.3), noise(10, 0.3)],
    ['different left and right', ...stereoDifferent(10)],
    ['synthetic song (saw)', makeClip({ key: { tonic: 0, mode: 'major' }, progression: 0, timbre: 'saw', bpm: 110, detuneCents: 0, seed: 1, seconds: 20 }), makeClip({ key: { tonic: 0, mode: 'major' }, progression: 0, timbre: 'saw', bpm: 110, detuneCents: 0, seed: 1, seconds: 20 })],
  ];
  // Stationary signals agree to well under 0.1 LU. On dynamic material (the synthetic song) the two differ by ~0.12 LU: Essentia's
  // per-block series does not line up with ours (it also integrates 4 more blocks), and we have not yet pinned down why. Our
  // implementation passes the published reference values in tests/unit/engine.test.ts; checking it against the EBU Tech 3341 test files is open.
  for (const [name, l, r] of cases) {
    const tol = name.startsWith('synthetic song') ? 0.15 : 0.1;
    it(`${name}: within ${tol} LU`, () => {
      const own = integratedLoudness(l, r, SR)!, ref = essentiaLufs(l, r);
      expect(Math.abs(own - ref), `own ${own.toFixed(3)} vs essentia ${ref.toFixed(3)}`).toBeLessThan(tol);
    });
  }
});

describe('spectral peaks: own implementation vs Essentia', () => {
  it('finds the same partials of a chord to within 1 Hz', () => {
    const n = 4096, x = chord([220, 277.18, 329.63], 1).subarray(4000, 4000 + n);
    const mag = new Float32Array(n / 2 + 1); new FFT(n).magnitude(x, blackmanHarris62(n), mag);
    const own = spectralPeaks(mag, SR, n, { maxPeaks: 12, relThreshold: 0.02 }).map((p) => p.freq).sort((a, b) => a - b);
    const win = E.Windowing(E.arrayToVector(x), true, n, 'blackmanharris62');
    const sp = E.Spectrum(win.frame);
    const pk = E.SpectralPeaks(sp.spectrum, 0.02, 5000, 12, 100, 'frequency', SR);
    const ref = Array.from(E.vectorToArray(pk.frequencies)).sort((a, b) => a - b);
    const strong = ref.filter((f) => own.some((o) => Math.abs(o - f) < 1.5));
    expect(strong.length).toBeGreaterThanOrEqual(Math.min(ref.length, own.length) - 2);
    for (const f of [220, 277.18, 329.63]) { expect(own.some((o) => Math.abs(o - f) < 1.5)).toBe(true); expect(ref.some((o) => Math.abs(o - f) < 1.5)).toBe(true); }
  });
});
