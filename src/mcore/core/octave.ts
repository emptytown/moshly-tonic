/**
 * Octave check for a pitch estimate. A period detector can lock onto the second harmonic when the fundamental is weak (a bass
 * through a phone microphone): it reports f while the note is f/2. The partials tell them apart: a note at f/2 has energy at the
 * odd multiples of f/2 (f/2, 3f/2, 5f/2 ...), which a note at f cannot have. Measured with Goertzel on a Hann-windowed block.
 */
function goertzel(x: ArrayLike<number>, sr: number, hz: number): number {
  const n = x.length, w = (2 * Math.PI * hz) / sr, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)); const s = x[i] * h + c * s1 - s2; s2 = s1; s1 = s; }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

/**
 * Power of the odd partials of f/2 over the even ones (the partials of f), up to `maxHz`. Above `ratio` (0.1 = -10 dB) the note
 * is f/2. The block must hold a few periods of f/2 for the partials to resolve (8192 samples at 48 kHz: 170 ms, fine above ~25 Hz).
 */
export function oddPartialRatio(x: ArrayLike<number>, sr: number, hz: number, maxHz = 1500): number {
  const h = hz / 2; let odd = 0, even = 0;
  for (let k = 1; k * h <= Math.min(maxHz, sr / 2); k++) (k % 2 ? (odd += goertzel(x, sr, k * h)) : (even += goertzel(x, sr, k * h)));
  return even > 0 ? odd / even : 0;
}

/** The pitch after the octave check: f/2 when its odd partials are present (and f/2 is not below `minHz`), else f. */
export function checkOctave(x: ArrayLike<number>, sr: number, hz: number, opts: { ratio?: number; minHz?: number } = {}): number {
  const { ratio = 0.1, minHz = 25 } = opts;
  return hz / 2 >= minHz && oddPartialRatio(x, sr, hz) > ratio ? hz / 2 : hz;
}
