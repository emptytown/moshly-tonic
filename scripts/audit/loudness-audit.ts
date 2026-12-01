/** Audit of src/mcore/core/loudness.ts: K-weighting at 44.1 and 48 kHz vs the analogue prototype and BS.1770-4 tables, EBU 3341 style sine tests. */
import { kWeighting, integratedLoudness } from '../../src/mcore/core/loudness';
type Bq = { b0: number; b1: number; b2: number; a1: number; a2: number };
const resp = (q: Bq, f: number, sr: number) => {
  const w = (2 * Math.PI * f) / sr, c1 = [Math.cos(w), -Math.sin(w)], c2 = [Math.cos(2 * w), -Math.sin(2 * w)];
  const num = [q.b0 + q.b1 * c1[0] + q.b2 * c2[0], q.b1 * c1[1] + q.b2 * c2[1]], den = [1 + q.a1 * c1[0] + q.a2 * c2[0], q.a1 * c1[1] + q.a2 * c2[1]];
  return Math.hypot(num[0], num[1]) / Math.hypot(den[0], den[1]);
};
const db = (x: number) => 20 * Math.log10(x);
const dig = (sr: number, f: number) => { const [s, h] = kWeighting(sr); return db(resp(s, f, sr) * resp(h, f, sr)); };
// Analogue prototype (RBJ-like, parameters from the standard)
const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416, Q1 = 0.7071752369554196, Q2 = 0.5003270373238773;
const ana = (f: number) => {
  const x1 = f / 1681.974450955533, x2 = f / 38.13547087602444;
  const cm = (re: number, im: number) => Math.hypot(re, im);
  const sh = cm(1 - Vh * x1 * x1, Vb * x1 / Q1) / cm(1 - x1 * x1, x1 / Q1);
  const hp = (x2 * x2) / cm(1 - x2 * x2, x2 / Q2);
  return db(sh * hp);
};
// Published 48 kHz coefficients, BS.1770-4 Tables 1 and 2
const std48: [Bq, Bq] = [{ b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585 }, { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 }];
const eng48 = kWeighting(48000);
console.log('coef 48k engine vs standard (max abs diff):', Math.max(...(['b0', 'b1', 'b2', 'a1', 'a2'] as const).flatMap((k) => [Math.abs(eng48[0][k] - std48[0][k]), Math.abs(eng48[1][k] - std48[1][k])])).toExponential(2));
console.log('f(Hz)   analogue   44.1k    48k    std48-table  | 44.1k-ana  48k-ana');
for (const f of [20, 38, 100, 1000, 1682, 4000, 10000, 16000]) {
  const s48 = db(resp(std48[0], f, 48000) * resp(std48[1], f, 48000));
  console.log(String(f).padEnd(7), ana(f).toFixed(3).padStart(9), dig(44100, f).toFixed(3).padStart(8), dig(48000, f).toFixed(3).padStart(8), s48.toFixed(3).padStart(10), '|', (dig(44100, f) - ana(f)).toFixed(3).padStart(8), (dig(48000, f) - ana(f)).toFixed(3).padStart(8));
}
// Sine tests
const sine = (f: number, dbfs: number, sr: number, s: number) => Float32Array.from({ length: Math.round(sr * s) }, (_, i) => 10 ** (dbfs / 20) * Math.sin((2 * Math.PI * f * i) / sr));
for (const sr of [44100, 48000]) {
  const x = sine(997, -20, sr, 20);
  console.log(`sr ${sr}: 997 Hz -20 dBFS stereo =`, integratedLoudness(x, x, sr)?.toFixed(3), 'LUFS (EBU 3341 case 1: -23.0); left only =', integratedLoudness(x, new Float32Array(x.length), sr)?.toFixed(3), '(expect -26.0)');
  const x2 = sine(997, -23, sr, 20);
  console.log(`   -23 dBFS stereo = ${integratedLoudness(x2, x2, sr)?.toFixed(3)} (expect -26.0)`);
}
// Gating (EBU Tech 3341 case 5/6 style): 20 s at -26 LUFS-ish then 20 s at -36 dB lower, absolute+relative gate must drop the quiet part when it is >10 LU below
{
  const sr = 44100, a = sine(997, -20, sr, 20), b = sine(997, -40, sr, 20);
  const x = new Float32Array(a.length + b.length); x.set(a); x.set(b, a.length);
  console.log('gating: loud 20 s (-23 LUFS) + 20 s 20 dB lower -> ', integratedLoudness(x, x, sr)?.toFixed(3), '(expect -23.0: quiet part is >10 LU below and gated out)');
  const c = sine(997, -26, sr, 20), y = new Float32Array(a.length + c.length); y.set(a); y.set(c, a.length);
  const exp = 10 * Math.log10((10 ** (-23.0 / 10) + 10 ** (-29.0 / 10)) / 2);
  console.log('gating: -23 + -29 LUFS (6 LU apart, both kept) ->', integratedLoudness(y, y, sr)?.toFixed(3), 'expect', exp.toFixed(3));
  const z = sine(997, -60, sr, 20); const w = new Float32Array(a.length + z.length); w.set(a); w.set(z, a.length);
  console.log('gating: -63 LUFS part below nothing but relative -> ', integratedLoudness(w, w, sr)?.toFixed(3));
}
// Dual mono vs stereo: same file on both channels == +3.01 dB over one channel
{ const sr = 44100, x = sine(997, -20, sr, 10); console.log('dual-mono minus single channel (dB):', (integratedLoudness(x, x, sr)! - integratedLoudness(x, new Float32Array(x.length), sr)!).toFixed(3)); }
// 0.691 offset check: K-weight gain at 997 Hz
console.log('K-weight gain at 997 Hz (dB), 48k:', dig(48000, 997).toFixed(4), ' 44.1k:', dig(44100, 997).toFixed(4), ' -> offset -0.691 compensates ~+0.691 dB');
