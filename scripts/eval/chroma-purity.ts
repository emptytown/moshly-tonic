// How much of the chroma energy lands on the notes actually played? Own chroma versus Essentia's HPCP.
//   tsx scripts/eval/chroma-purity.ts
import { meanChroma } from '../../src/analysis/chroma';
import { extractChromaFeatures } from '../../src/analysis/features';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { SR, chord } from '../../tests/helpers/synth';

const E = await nodeEssentia();
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const cases: [string, number[]][] = [
  ['C major triad', [60, 64, 67]], ['A minor triad', [57, 60, 64]], ['G7', [55, 59, 62, 65]], ['F#m', [54, 57, 61]], ['Bb major', [58, 62, 65]], ['Dm7 wide', [50, 57, 60, 65]],
];
const purity = (c: number[], pcs: number[]) => { const t = c.reduce((a, b) => a + b, 0); return t > 0 ? pcs.reduce((a, p) => a + c[p % 12], 0) / t : 0; };
console.log('chord          notes-only share of chroma energy:  essentia HPCP   own');
let sumE = 0, sumO = 0;
for (const [name, notes] of cases) {
  const x = chord(notes.map(hz), 8);
  const w = (f: { energy: number[]; chroma: Float32Array[] }) => meanChroma(f.chroma, f.energy);
  const fe = extractChromaFeatures(E, x, SR), fo = extractChromaOwn(x, SR);
  const pe = purity(w(fe), notes), po = purity(w(fo), notes); sumE += pe; sumO += po;
  console.log(name.padEnd(14), `${(100 * pe).toFixed(0).padStart(24)}%   ${(100 * po).toFixed(0).padStart(10)}%   (tuning own ${fo.tuningCents.toFixed(0)} c)`);
}
console.log('mean'.padEnd(14), `${(100 * sumE / cases.length).toFixed(0).padStart(24)}%   ${(100 * sumO / cases.length).toFixed(0).padStart(10)}%`);
