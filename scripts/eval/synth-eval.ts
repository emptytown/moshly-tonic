// Key detection on the synthetic corpus, with a calibration table (is "80 % confident" right ~80 % of the time?).
//   pnpm eval:synth [--per 4] [--seconds 20] [--seed 0] [--json out.json]
//   --seed N builds a different corpus: use one the calibration never saw to check generalisation.
import fs from 'node:fs';
import { label, mirexScore } from './score';
import { PROGRESSION_KIND, corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const specs = corpus(Number(opt('--per', '4')), Number(opt('--seconds', '20')), Number(opt('--seed', '0')));
import { runPool } from './pool';
import type { AnalysisResult } from '../../src/analysis/types';
const rows: { fam: boolean; famConf: number; truth: string; guess: string; mirex: number; exact: boolean; conf: number; margin: number; verdict: string; top3: boolean; timbre: string; detune: number; kind: string }[] = [];
const t0 = Date.now();
const results = await runPool<AnalysisResult>('analyse', specs);
specs.forEach((s, i) => {
  const r = results[i];
  const g = { tonic: r.key.candidates[0].tonic, mode: r.key.candidates[0].mode };
  const m = mirexScore(s.key, g);
  rows.push({ truth: label(s.key), guess: label(g), mirex: m, exact: m === 1, conf: r.key.confidence, fam: r.key.family.keys.includes(label(s.key)), famConf: r.key.family.confidence, margin: r.key.margin, verdict: r.key.verdict, top3: r.key.candidates.slice(0, 3).some((c) => c.tonic === s.key.tonic && c.mode === s.key.mode), timbre: s.timbre, detune: s.detuneCents, kind: PROGRESSION_KIND[s.key.mode][s.progression % 4] });
});
const n = rows.length, avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0) / n;
console.log(`clips: ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
console.log(`exact ${(100 * avg((r) => +r.exact)).toFixed(1)}%   top3 ${(100 * avg((r) => +r.top3)).toFixed(1)}%   MIREX ${(100 * avg((r) => r.mirex)).toFixed(1)}%`);
console.log(`mean confidence ${(100 * avg((r) => r.conf)).toFixed(1)}%   mean margin ${avg((r) => r.margin).toFixed(3)}   flagged ambiguous ${(100 * avg((r) => +(r.verdict === 'ambiguous'))).toFixed(1)}%`);
for (const k of ['decisive', 'ambiguous']) { const b = rows.filter((r) => r.kind === k); console.log(`${k.padEnd(9)} progressions: ${b.length} clips, exact ${(100 * b.filter((r) => r.exact).length / b.length).toFixed(0)}%, top3 ${(100 * b.filter((r) => r.top3).length / b.length).toFixed(0)}%, mean confidence ${(100 * b.reduce((a, r) => a + r.conf, 0) / b.length).toFixed(0)}%`); }
console.log(`family (key or its relative): right ${(100 * avg((r) => +r.fam)).toFixed(1)}%   mean family confidence ${(100 * avg((r) => r.famConf)).toFixed(1)}%`);
const byT: Record<string, number[]> = {};
rows.forEach((r) => (byT[r.timbre] ??= []).push(+r.exact));
console.log('exact by timbre:', Object.entries(byT).map(([k, v]) => `${k} ${(100 * v.reduce((a, b) => a + b, 0) / v.length).toFixed(0)}%`).join('  '));
console.log('\nconfidence bin   clips   exact-correct   (calibrated when the two columns match)');
for (let lo = 0; lo < 1; lo += 0.2) {
  const b = rows.filter((r) => r.conf >= lo && r.conf < lo + 0.2 + (lo > 0.7 ? 1e-9 : 0));
  if (b.length) console.log(`${(lo * 100).toFixed(0).padStart(3)}-${((lo + 0.2) * 100).toFixed(0).padEnd(3)}%       ${String(b.length).padStart(4)}    ${(100 * b.filter((r) => r.exact).length / b.length).toFixed(0).padStart(4)}%   (mean conf ${(100 * b.reduce((a, r) => a + r.conf, 0) / b.length).toFixed(0)}%)`);
}
const wrong = rows.filter((r) => !r.exact);
console.log('\nmost common errors:', Object.entries(wrong.reduce((a: Record<string, number>, r) => { const k = `${r.truth} -> ${r.guess}`; a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} x${v}`).join('; '));
const out = opt('--json', '');
if (out) fs.writeFileSync(out, JSON.stringify(rows));
