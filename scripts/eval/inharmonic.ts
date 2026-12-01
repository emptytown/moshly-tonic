// Stiff strings (piano, harp, guitar bass strings): partial n sits at n * f0 * sqrt(1 + B n^2), not at n * f0.
// How much of the own chroma lands on the notes played, for chords of stiff-string tones, with and without modelling B?
//   tsx scripts/eval/inharmonic.ts
import { meanChroma } from '../../src/analysis/chroma';
import { extractChromaOwn } from '../../src/mcore/core/chroma';

const SR = 44100;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** Typical piano: B about 2e-4 in the middle, rising to 1e-3 and more in the low strings (Fletcher 1964; Young 1952). */
const bOf = (m: number, scale: number) => scale * (m < 48 ? 1e-3 : m < 72 ? 3e-4 : 1.2e-3);
function tone(m: number, bScale: number, out: Float32Array, amp: number) {
  const f0 = hz(m), B = bOf(m, bScale);
  for (let n = 1; n <= 14; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n); if (f > 9000) break;
    const a = amp / n ** 1.1, w = (2 * Math.PI * f) / SR;
    for (let i = 0; i < out.length; i++) out[i] += a * Math.sin(w * i) * Math.exp(-i / SR / (1.5 / (1 + 0.15 * n)));
  }
}
function chordOf(notes: number[], bScale: number) {
  const x = new Float32Array(SR * 6);
  for (const m of notes) tone(m, bScale, x, 0.06);
  return x;
}
const purity = (c: number[], pcs: number[]) => { const t = c.reduce((a, b) => a + b, 0); const u = [...new Set(pcs.map((p) => p % 12))]; return t > 0 ? u.reduce((a, p) => a + c[p], 0) / t : 0; };
const CASES: [string, number[]][] = [
  ['C major, low voicing', [36, 43, 52, 55, 60]], ['Dm7 jazz shell', [38, 48, 53, 57]], ['G7 rootless', [53, 59, 62, 65]],
  ['Fmaj7 wide', [29, 41, 52, 57, 60]], ['Am low', [33, 45, 52, 57, 60]], ['E major bass', [28, 40, 47, 56, 59]], ['Bb major mid', [46, 58, 62, 65, 70]],
];
const tests = process.argv.includes('--b') ? process.argv[process.argv.indexOf('--b') + 1].split(',').map(Number) : [0, 2e-4, 4e-4, 8e-4];
for (const bScale of [0, 1, 2]) {
  console.log(`\nstring stiffness x${bScale} (0 = ideal harmonic strings)`);
  console.log('model B'.padEnd(10) + CASES.map(([n]) => n.slice(0, 11).padStart(12)).join('') + '        mean');
  for (const B of tests) {
    const row = CASES.map(([, notes]) => {
      const f = extractChromaOwn(chordOf(notes, bScale), SR, () => {}, { inharmonicity: B } as never);
      return purity(meanChroma(f.chroma, f.energy), notes);
    });
    console.log(String(B).padEnd(10) + row.map((p) => `${(100 * p).toFixed(0)}%`.padStart(12)).join('') + `   ${(100 * row.reduce((a, b) => a + b, 0) / row.length).toFixed(1)}%`);
  }
}
