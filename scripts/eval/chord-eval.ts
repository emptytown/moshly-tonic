// Chord accuracy on the synthetic corpus (it knows the chord of every beat): old estimator versus the key-aware one.
//   tsx scripts/eval/chord-eval.ts [--per 2] [--seconds 20] [--seed 0]
import { estimateChords, estimateChordsInKey, type ChordSpan } from '../../src/analysis/chords';
import { meanChroma } from '../../src/analysis/chroma';
import type { ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, estimateKey } from '../../src/analysis/key';
import { NOTE_NAMES } from '../../src/analysis/theory';
import { runPool } from './pool';
import { corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const specs = corpus(Number(opt('--per', '2')), Number(opt('--seconds', '20')), Number(opt('--seed', '0')));
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
const PROGS = { major: [[0, 4, 5, 3], [0, 5, 3, 4], [1, 4, 0, 0], [0, 3, 4, 0]], minor: [[0, 5, 2, 6], [0, 3, 14, 0], [0, 5, 14, 0], [0, 6, 5, 14]] };
/** Triad name at time t, as the synthetic generator plays it: 4 beats per chord. Diminished degrees are reported as minor. */
function truthAt(i: number, t: number): string {
  const s = specs[i], scale = s.key.mode === 'major' ? MAJOR : MINOR, beat = 60 / s.bpm;
  const deg = PROGS[s.key.mode][s.progression % 4][Math.floor(t / beat / 4) % 4];
  if (deg === 14) return NOTE_NAMES[(s.key.tonic + scale[4]) % 12];
  const root = scale[deg % 7], third = scale[(deg + 2) % 7], third_i = (third - root + 12) % 12;
  return NOTE_NAMES[(s.key.tonic + root) % 12] + (third_i === 3 ? 'm' : '');
}
const at = (spans: ChordSpan[], t: number) => spans.find((x) => t >= x.start && t < x.end)?.chord ?? 'N';

type Cfg = { windowSeconds: number; sharpness: number; stay: number; offKeyPenalty: number };
const grids: Cfg[] = [];
for (const windowSeconds of [1, 1.5]) for (const sharpness of [5, 10, 20]) for (const stay of [0.5, 0.7, 0.85]) for (const offKeyPenalty of [0, 1, 2]) grids.push({ windowSeconds, sharpness, stay, offKeyPenalty });

for (const engine of ['essentia', 'own'] as const) {
  const feats = (await runPool<ChromaFeatures>('features', specs, engine === 'own' ? { engine: 'own' } : {})) as ChromaFeatures[];
  const detected = feats.map((f) => { const w = f.energy; const k = estimateKey(meanChroma(f.chroma, w), 5, { bass: meanChroma(f.bass, w) }, DEFAULT_KEY_OPTIONS); return { tonic: k.candidates[0].tonic, mode: k.candidates[0].mode }; });
  const score = (get: (i: number) => ChordSpan[]) => { let ok = 0, n = 0; feats.forEach((_, i) => { const spans = get(i), beat = 60 / specs[i].bpm; for (let t = beat; t < specs[i].seconds - beat; t += beat * 2) { n++; if (at(spans, t) === truthAt(i, t)) ok++; } }); return (100 * ok) / n; };
  const base = score((i) => estimateChords(feats[i].chroma, feats[i].frameSeconds));
  const rows = grids.map((g) => ({ g, det: score((i) => estimateChordsInKey(feats[i].chroma, feats[i].frameSeconds, detected[i], g)), tru: score((i) => estimateChordsInKey(feats[i].chroma, feats[i].frameSeconds, specs[i].key, g)) }));
  console.log(`\n${engine}: old estimator ${base.toFixed(1)}%   (key right in ${(100 * detected.filter((d, i) => d.tonic === specs[i].key.tonic && d.mode === specs[i].key.mode).length / detected.length).toFixed(0)}% of clips)`);
  const chosen = rows.find((r) => r.g.windowSeconds === 1 && r.g.sharpness === 20 && r.g.stay === 0.5 && r.g.offKeyPenalty === 1)!;
  console.log(`CHOSEN default (window 1, sharpness 20, stay 0.5, penalty 1): ${chosen.det.toFixed(1)}% with the detected key  vs old ${base.toFixed(1)}%`);
  console.log('best key-aware settings (accuracy with the detected key | with the true key):');
  for (const r of rows.sort((a, b) => b.det - a.det).slice(0, 6)) console.log(`  window ${r.g.windowSeconds} sharp ${String(r.g.sharpness).padEnd(2)} stay ${r.g.stay} penalty ${r.g.offKeyPenalty}   ${r.det.toFixed(1)}% | ${r.tru.toFixed(1)}%`);
}
