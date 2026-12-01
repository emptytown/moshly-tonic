/** Audit of src/mcore/core/pitch.ts estimateTuningCents: type-I error, power, and the systematic bias of harmonic partials. */
import { estimateTuningCents, type PeakFrame } from '../../src/mcore/core/pitch';
let seed = 99; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const hz = (semis: number, cents: number) => 440 * 2 ** ((semis + cents / 100) / 12);
const dec = (c: number) => c.toFixed(1);
// A. Systematic offset of harmonic partials of perfectly tuned 12-TET notes (cents from the semitone grid)
console.log('partial offset from the equal-tempered grid, cents (h=1..16):', Array.from({ length: 16 }, (_, i) => { const x = 1200 * Math.log2(i + 1); return (((x % 100) + 150) % 100 - 50).toFixed(1); }).join(' '));
for (const a of [1, 1.5, 2]) {
  let re = 0, im = 0, tot = 0; for (let h = 1; h <= 20; h++) { const m = (h ** -a) ** 0.5, off = (1200 * Math.log2(h)) / 100, ph = 2 * Math.PI * off; re += m * Math.cos(ph); im += m * Math.sin(ph); tot += m; }
  console.log(`tuned recording, spectral tilt h^-${a} (m = amp^0.5), partials 1..20: estimated offset = ${dec((Math.atan2(im, re) / (2 * Math.PI)) * 100)} cents, R = ${(Math.hypot(re, im) / tot).toFixed(2)}`);
}
// B. Type I error: no tuning information at all. Peaks drawn uniform in fractional semitone. Frame structure: K peaks per frame sharing ONE random phase (worst case of dependence) or all independent.
function trial(nFrames: number, K: number, mode: 'indep' | 'shared' | 'sustained', detune = 0, noiseShare = 0, jitter = 0) {
  const frames: PeakFrame[] = []; let prev = rnd();
  for (let f = 0; f < nFrames; f++) {
    const fr: number[] = [], mm: number[] = []; const shared = mode === 'sustained' ? (rnd() < 0.7 ? prev : rnd()) : rnd(); prev = shared;
    for (let k = 0; k < K; k++) {
      const noisy = rnd() < noiseShare;
      let semis: number;
      if (detune !== 0 || noiseShare > 0 || jitter > 0) semis = noisy ? Math.floor(rnd() * 60) + rnd() : Math.floor(rnd() * 60) + detune / 100 + (gauss() * jitter) / 100;
      else semis = mode === 'indep' ? Math.floor(rnd() * 60) + rnd() : Math.floor(rnd() * 60) + shared;
      fr.push(hz(semis - 12, 0)); mm.push(0.2 + rnd());
    }
    frames.push({ f: Float32Array.from(fr), m: Float32Array.from(mm) });
  }
  return estimateTuningCents(frames);
}
console.log('\nType I error (fraction of runs that return a non-zero offset when pitches are uniform in the cent circle), 2000 runs each:');
for (const [n, K] of [[50, 20], [200, 20], [500, 40], [100, 5]] as const)
  for (const mode of ['indep', 'shared', 'sustained'] as const) { let fp = 0; for (let r = 0; r < 2000; r++) if (trial(n, K, mode) !== 0) fp++; console.log(`  frames=${n} peaks/frame=${K} ${mode.padEnd(9)} false positives ${(fp / 2000 * 100).toFixed(2)} % (nominal exp(-12)=0.0006 %)`); }
console.log('\nPower: true detune d cents, peaks Gaussian jitter sigma=8 cents around the shifted grid, 30 % of peaks noise (uniform). 400 runs; hit = estimate within 5 cents of d.');
for (const [n, K] of [[30, 20], [100, 20], [300, 20]] as const) {
  const row: string[] = [];
  for (const d of [10, 20, 30, 40, 50]) { let ok = 0, nz = 0; for (let r = 0; r < 400; r++) { const e = trial(n, K, 'indep', d, 0.3, 8); if (e !== 0) nz++; if (Math.abs(Math.abs(e) - 50 * (d === 50 ? 1 : 0) - (d === 50 ? 0 : d)) < 5 || (d === 50 && Math.abs(e) > 45)) ok++; } row.push(`${d}c: detected ${(nz / 4).toFixed(0)}% right ${(ok / 4).toFixed(0)}%`); }
  console.log(`  frames=${n}: ${row.join(' | ')}`);
}
