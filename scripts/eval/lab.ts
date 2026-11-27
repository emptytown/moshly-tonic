// Compare key-detection variants quickly: extract chroma features once (cached, parallel), then score many options.
//   pnpm tsx scripts/eval/lab.ts [--per 4] [--seconds 20] [--fresh]
import fs from 'node:fs';
import path from 'node:path';
import { meanChroma } from '../../src/analysis/chroma';
import type { ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, rankKeys, type KeyOptions, type ProfileName } from '../../src/analysis/key';
import { mirexScore } from './score';
import { runPool } from './pool';
import { PROGRESSION_KIND, corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const per = Number(opt('--per', '4')), seconds = Number(opt('--seconds', '20')), seed = Number(opt('--seed', '0'));
const specs = corpus(per, seconds, seed);
const dir = path.resolve('scripts/eval/.cache'); fs.mkdirSync(dir, { recursive: true });

const WANT = (process.env.LAB_ONLY ?? '').split(',').filter(Boolean);
const EXTRACTIONS_ALL: Record<string, Record<string, unknown>> = { 'untuned': { tune: false }, 'tuned': { tune: true }, 'tuned+harm2': { tune: true, harmonics: 2 }, 'own': { engine: 'own' }, 'own-pow1': { engine: 'own', compress: 1 }, 'own-roll1': { engine: 'own', rolloff: 1 }, 'own-notune': { engine: 'own', tune: false }, 'own-4096': { engine: 'own', fftSize: 4096, hop: 2048 }, 'own-notes10': { engine: 'own', maxNotes: 10, stopRatio: 0.05 }, 'own-h12': { engine: 'own', harmonics: 12 }, 'own-4096-n10': { engine: 'own', fftSize: 4096, hop: 2048, maxNotes: 10, stopRatio: 0.05 } };
const EXTRACTIONS = Object.fromEntries(Object.entries(EXTRACTIONS_ALL).filter(([k]) => !WANT.length || WANT.includes(k)));
const feats: Record<string, ChromaFeatures[]> = {};
for (const [name, o] of Object.entries(EXTRACTIONS)) {
  const file = path.join(dir, `feat-${name}-${per}x${seconds}${seed ? '-s' + seed : ''}.json`);
  if (!args.includes('--fresh') && fs.existsSync(file)) { feats[name] = JSON.parse(fs.readFileSync(file, 'utf8')); continue; }
  const t0 = Date.now();
  const res = await runPool<ChromaFeatures>('features', specs, o);
  feats[name] = res.map((r) => ({ ...r, chroma: r.chroma.map((x) => Array.from(x, (v) => +v.toFixed(4))), bass: r.bass.map((x) => Array.from(x, (v) => +v.toFixed(4))) })) as unknown as ChromaFeatures[];
  fs.writeFileSync(file, JSON.stringify(feats[name]));
  console.log(`extracted ${name} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

function evaluate(name: string, o: KeyOptions) {
  let exact = 0, mirex = 0, top3 = 0, dec = [0, 0], amb = [0, 0], n = 0;
  feats[name].forEach((f, i) => {
    const s = specs[i];
    const w = f.energy;
    const c = meanChroma(f.chroma, w), b = meanChroma(f.bass, w);
    const r = rankKeys(c, b, o);
    const g = r[0].id, m = mirexScore(s.key, g);
    n++; mirex += m; if (m === 1) exact++;
    if (r.slice(0, 3).some((x) => x.id.tonic === s.key.tonic && x.id.mode === s.key.mode)) top3++;
    const k = PROGRESSION_KIND[s.key.mode][s.progression % 4] === 'decisive' ? dec : amb;
    k[0] += m === 1 ? 1 : 0; k[1]++;
  });
  return { exact: exact / n, top3: top3 / n, mirex: mirex / n, dec: dec[0] / dec[1], amb: amb[0] / amb[1] };
}

const rows: { label: string; r: ReturnType<typeof evaluate> }[] = [];
const profileSets: ProfileName[][] = [['temperley'], ['krumhansl'], ['temperley', 'krumhansl']];
for (const ex of Object.keys(EXTRACTIONS)) for (const profiles of profileSets) for (const bassWeight of [0, 0.25, 0.5, 1]) for (const compress of [1, 0.5, 0.35]) {
  const o: KeyOptions = { ...DEFAULT_KEY_OPTIONS, profiles, bassWeight, compress };
  rows.push({ label: `${ex.padEnd(12)} ${profiles.map((p) => p[0]).join('+').padEnd(4)} bass ${String(bassWeight).padEnd(4)} pow ${compress}`, r: evaluate(ex, o) });
}
rows.sort((a, b) => b.r.mirex - a.r.mirex);
console.log('variant                              exact  top3  MIREX  decisive  ambiguous');
const show = opt('--filter', ''); const list = show ? rows.filter((x) => new RegExp(show).test(x.label)) : [...rows.slice(0, 12), ...rows.filter((x) => /untuned\s+t\s+bass 0\s+pow 1$/.test(x.label))];
for (const { label, r } of list.slice(0, Number(opt('--limit', '40')))) console.log(`${label.padEnd(36)} ${(100 * r.exact).toFixed(0).padStart(4)}% ${(100 * r.top3).toFixed(0).padStart(4)}% ${(100 * r.mirex).toFixed(0).padStart(5)}%  ${(100 * r.dec).toFixed(0).padStart(6)}%  ${(100 * r.amb).toFixed(0).padStart(7)}%`);
