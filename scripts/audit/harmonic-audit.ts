/** Audit of chroma.ts harmonic explanation: tolerance conversion, Fletcher stiffness, and greedy mis-attribution on synthetic dyads/triads. */
import { explainFrame, DEFAULT_OWN_CHROMA as O, stiffnessAt } from '../../src/mcore/core/chroma';
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
// 1. tolerance conversion: 40 cents -> ln ratio
const tol = (40 / 1200) * Math.LN2; console.log('tol (ln ratio) =', tol.toFixed(6), ' exp(tol)=', Math.exp(tol).toFixed(6), ' 2^(40/1200)=', (2 ** (40 / 1200)).toFixed(6), ' (equal -> correct natural-log ratio; nearest() uses |ln(f/hz)|)');
// 2. Fletcher: f_h = h f0 sqrt(1 + B h^2). Show partial offset in cents for typical piano B.
for (const B of [1e-4, 4e-4, 1.3e-3]) console.log(`B=${B}: partial h=1..10 sharpness (cents):`, Array.from({ length: 10 }, (_, i) => (1200 * Math.log2(Math.sqrt(1 + B * (i + 1) ** 2))).toFixed(1)).join(' '));
console.log('stiffnessAt multipliers (bass <48: 3.3, mid: 1, treble >=72: 4); real piano B(MIDI) follows ~1e-4 mid, ~1e-3 below C2, and ~1e-2 above C7 (Fletcher 1964; Young 1952):', [30, 40, 60, 80].map((n) => `${n}:${stiffnessAt(n)}`).join(' '));
// 3. greedy attribution on synthetic spectra, exact frequencies (no estimation error), amplitudes h^-tilt
function chordPeaks(notes: number[], nh: number, tilt: number, tuningCents = 0) {
  const pk: { f: number; a: number }[] = [];
  for (const n of notes) for (let h = 1; h <= nh; h++) pk.push({ f: midiHz(n) * h * 2 ** (tuningCents / 1200), a: h ** -tilt });
  // merge coincident partials (within 10 cents) by summing amplitudes
  pk.sort((x, y) => x.f - y.f); const merged: typeof pk = [];
  for (const p of pk) { const l = merged[merged.length - 1]; if (l && Math.abs(Math.log2(p.f / l.f)) * 1200 < 10) l.a += p.a; else merged.push({ ...p }); }
  const top = Math.max(...merged.map((p) => p.a));
  return { f: Float64Array.from(merged, (p) => p.f), m: Float64Array.from(merged, (p) => (p.a / top) ** O.compress) };
}
const shapes: Record<string, number[]> = { single: [0], octave: [0, 12], fifth: [0, 7], 'major third': [0, 4], 'major triad': [0, 4, 7], 'minor triad': [0, 3, 7], 'maj triad 1st inv': [0, 3, 8] };
console.log('\nShare of chroma energy on pitch classes NOT in the chord (mean over roots MIDI 36..60, then worst root); and share on the most common wrong class.');
for (const nh of [6, 12]) for (const tilt of [0.5, 1, 2]) {
  const out: string[] = [];
  for (const [name, iv] of Object.entries(shapes)) {
    let sumWrong = 0, worst = 0, worstRoot = 0, cnt = 0;
    for (let root = 36; root <= 60; root++) {
      const notes = iv.map((i) => root + i), pcs = new Set(notes.map((n) => n % 12));
      const { f, m } = chordPeaks(notes, nh, tilt); const [c] = explainFrame(f, m, 0, O);
      const tot = c.reduce((a, b) => a + b, 0); let wrong = 0; c.forEach((v, k) => { if (!pcs.has(k)) wrong += v; });
      const share = tot > 0 ? wrong / tot : 1; sumWrong += share; cnt++; if (share > worst) { worst = share; worstRoot = root; }
    }
    out.push(`${name}: ${(100 * sumWrong / cnt).toFixed(1)}% (worst ${(100 * worst).toFixed(0)}% @${worstRoot})`);
  }
  console.log(`harmonics=${nh} tilt=${tilt}: ${out.join(' | ')}`);
}
// 4. stability under detune: chord at +30 cents analysed with tuning 0 vs the correct tuning
console.log('\nmajor triad on C3, 8 harmonics tilt 1, detuned +35 cents, analysed assuming tuning 0 / correct:');
for (const t of [0, 35]) { const { f, m } = chordPeaks([48, 52, 55], 8, 1, 35); const [c] = explainFrame(f, m, t, O); const tot = c.reduce((a, b) => a + b, 0); console.log(`  analysis tuning=${t}: chroma`, Array.from(c, (v) => (v / tot).toFixed(2)).join(' ')); }
