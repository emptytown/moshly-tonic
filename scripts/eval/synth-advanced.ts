// A round of new synthetic music in the idioms the first corpus lacks: jazz (7th chords, ii-V-I, tritone substitution, blues with dominant
// tonic, modal vamps) and classical (harmonic minor with leading tone, secondary dominants, circle of fifths). Key and chords are known by construction.
//   tsx scripts/eval/synth-advanced.ts [--engine essentia|own] [--seconds 16] [--seed 1]
import { meanChroma } from '../../src/analysis/chroma';
import { extractChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, estimateKey, type KeyOptions } from '../../src/analysis/key';
import { stepsOf } from '../../src/analysis/function';
import { CONFORMAL_Q } from '../../src/engine/conformal';
import { estimateChordsInKey } from '../../src/analysis/chords';
import { NOTE_NAMES, relativeOf, type KeyId } from '../../src/analysis/theory';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { SR, rng } from './synth';
import { PROGS, TRIAD, clip, type Prog } from './synth-jazz';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const engine = opt('--engine', 'own') as 'own' | 'essentia', seconds = Number(opt('--seconds', '16')), seed0 = Number(opt('--seed', '1'));
const OPTS: KeyOptions = engine === 'own' ? { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own } : DEFAULT_KEY_OPTIONS;
const E = engine === 'essentia' ? await nodeEssentia() : null;
const triadIds = (p: Prog, tonic: number) => new Set(p.bars.map(([o, q]) => (TRIAD[q] ? `${(tonic + o) % 12}${TRIAD[q] === 'm' ? 'm' : ''}` : null)).filter((x): x is string => !!x));

const rows: { covered: boolean; clear: boolean; conf: number; prog: Prog; tonic: number; exact: boolean; fam: boolean; rec: number; prec: number; guess: string; note: string }[] = [];
for (const p of PROGS) for (let tonic = 0; tonic < 12; tonic += 1) {
  if ((tonic + PROGS.indexOf(p)) % 3 && !args.includes('--all')) continue; // 4 keys per progression keeps the run short; --all runs all 12
  const detune = Math.round((rng(seed0 + tonic)() - 0.5) * 60), x = clip(p, tonic, seed0 * 1000 + tonic * 17 + PROGS.indexOf(p), seconds, detune);
  const f = engine === 'own' ? extractChromaOwn(x, SR, () => {}, JSON.parse(opt('--own', '{}'))) : extractChromaFeatures(E!, x, SR);
  const steps = stepsOf(estimateChordsInKey(f.chroma, f.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 }));
  const kr = estimateKey(meanChroma(f.chroma, f.energy), 5, { bass: meanChroma(f.bass, f.energy), steps: process.argv.includes('--no-function') ? undefined : steps }, OPTS), top = { tonic: kr.candidates[0].tonic, mode: kr.candidates[0].mode };
  const truth: KeyId = { tonic, mode: p.mode }, rel = relativeOf(truth);
  const exact = top.tonic === tonic && top.mode === p.mode, fam = exact || (top.tonic === rel.tonic && top.mode === rel.mode);
  const spans = estimateChordsInKey(f.chroma, f.frameSeconds, top);
  const share = new Map<string, number>(); let tot = 0;
  for (const s of spans) if (s.chord !== 'N') { const id = `${NOTE_NAMES.indexOf(s.chord.replace(/m$/, '') as never)}${s.chord.endsWith('m') ? 'm' : ''}`; share.set(id, (share.get(id) ?? 0) + s.end - s.start); tot += s.end - s.start; }
  const found = new Set([...share].filter(([, v]) => v / (tot || 1) >= 0.04).map(([k]) => k)), truthSet = triadIds(p, tonic);
  const hit = [...found].filter((c) => truthSet.has(c)).length;
  rows.push({ covered: kr.set.keys.includes(`${NOTE_NAMES[tonic]} ${p.mode}`), clear: kr.verdict === 'clear', conf: kr.confidence, prog: p, tonic, exact, fam, rec: truthSet.size ? hit / truthSet.size : 1, prec: found.size ? hit / found.size : 0, guess: `${NOTE_NAMES[top.tonic]} ${top.mode}`, note: p.note });
}
const mean = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
console.log(`engine ${engine}: ${rows.length} clips of ${seconds} s`);
console.log('progression'.padEnd(18) + 'idiom'.padEnd(10) + 'key exact  family   chord recall  precision   chords (reduced to triads)');
for (const p of PROGS) {
  const r = rows.filter((x) => x.prog === p);
  console.log(p.id.padEnd(18) + p.idiom.padEnd(10) + `${(100 * mean(r.map((x) => +x.exact))).toFixed(0).padStart(7)}%  ${(100 * mean(r.map((x) => +x.fam))).toFixed(0).padStart(5)}%   ${(100 * mean(r.map((x) => x.rec))).toFixed(0).padStart(9)}%  ${(100 * mean(r.map((x) => x.prec))).toFixed(0).padStart(8)}%   ${p.note}`);
}
for (const idiom of ['jazz', 'modal', 'classical']) { const r = rows.filter((x) => x.prog.idiom === idiom); console.log(`${idiom.padEnd(9)} key exact ${(100 * mean(r.map((x) => +x.exact))).toFixed(0)}%  family ${(100 * mean(r.map((x) => +x.fam))).toFixed(0)}%  recall ${(100 * mean(r.map((x) => x.rec))).toFixed(0)}%  precision ${(100 * mean(r.map((x) => x.prec))).toFixed(0)}%`); }
console.log(`all       key exact ${(100 * mean(rows.map((x) => +x.exact))).toFixed(0)}%  family ${(100 * mean(rows.map((x) => +x.fam))).toFixed(0)}%  recall ${(100 * mean(rows.map((x) => x.rec))).toFixed(0)}%  precision ${(100 * mean(rows.map((x) => x.prec))).toFixed(0)}%`);
const wrongRows = rows.filter((x) => !x.exact), sure = rows.filter((x) => x.clear);
console.log(`margin of error: prediction set covers the truth in ${(100 * mean(rows.map((x) => +x.covered))).toFixed(0)}% of clips; wrong keys flagged ambiguous ${wrongRows.filter((x) => !x.clear).length}/${wrongRows.length}; of ${sure.length} clips called clear, ${sure.filter((x) => !x.exact).length} are wrong (${(100 * sure.filter((x) => !x.exact).length / Math.max(1, sure.length)).toFixed(0)}%); mean confidence right ${(100 * mean(rows.filter((x) => x.exact).map((x) => x.conf))).toFixed(0)}% / wrong ${(100 * mean(wrongRows.map((x) => x.conf))).toFixed(0)}%`);
console.log('confidently wrong:', sure.filter((x) => !x.exact).map((x) => `${x.prog.id}/${NOTE_NAMES[x.tonic]} ${x.prog.mode} -> ${x.guess} (${(100 * x.conf).toFixed(0)}%)`).join('; ') || 'none');
console.log('wrong keys:', rows.filter((x) => !x.exact).map((x) => `${x.prog.id}/${NOTE_NAMES[x.tonic]} ${x.prog.mode} -> ${x.guess}`).join('; ') || 'none');
