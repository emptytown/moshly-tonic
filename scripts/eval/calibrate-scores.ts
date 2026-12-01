// Item 8: (a) temperature scaling of the 24-key softmax "score" so it is a calibrated probability; (b) Mondrian conformal sets,
// one quantile per mode of the top key (major / minor), because the two modes do not err alike (minor keys lose to their
// relative major more often). Fitted on the synthetic calibration corpus, checked on a fresh synthetic corpus and on the real songs.
//   tsx scripts/eval/calibrate-scores.ts --root /folder/with/real/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OWN_KEY_OPTIONS } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { conformalQuantile } from '../../src/mcore/core/conformal';
import { rankKeys } from '../../src/mcore/core/key';
import { meanChroma } from '../../src/mcore/core/pitch';
import type { ChromaFeatures } from '../../src/mcore/core/types';
import { runPool } from './pool';
import { parseKey } from './score';
import { corpus, SR } from './synth';
import { clopperPearson } from './stats';

const root = path.resolve(process.argv[process.argv.indexOf('--root') + 1] ?? '.');
type Item = { truth: { tonic: number; mode: 'major' | 'minor' }; ranked: ReturnType<typeof rankKeys> };
const rank = (f: ChromaFeatures) => rankKeys(meanChroma(f.chroma, f.energy), meanChroma(f.bass, f.energy), OWN_KEY_OPTIONS);
const load = async (per: number, seed: number): Promise<Item[]> => { const specs = corpus(per, 20, seed); const f = await runPool<ChromaFeatures>('features', specs, { engine: 'own' }); return specs.map((s, i) => ({ truth: s.key, ranked: rank(f[i]) })); };
const cal = [...(await load(4, 7000)), ...(await load(4, 123))], test = await load(4, 0);
const real: Item[] = [];
for (const [file, , keyText, , start] of fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(','))) {
  const full = path.join(root, file); if (!keyText || !fs.existsSync(full)) continue;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '60', '-i', full, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  real.push({ truth: parseKey(keyText)! as Item['truth'], ranked: rank(extractChromaOwn(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), SR)) });
}
const isTruth = (it: Item, k: { tonic: number; mode: string }) => k.tonic === it.truth.tonic && k.mode === it.truth.mode;

// (a) temperature: negative log-likelihood of the true key under softmax(r / T)
const nll = (items: Item[], T: number) => items.reduce((a, it) => { const m = it.ranked[0].r; const z = it.ranked.reduce((s, x) => s + Math.exp((x.r - m) / T), 0); const t = it.ranked.find((x) => isTruth(it, x.id))!; return a - ((t.r - m) / T - Math.log(z)); }, 0) / items.length;
let bestT = 0.1, bestN = nll(cal, 0.1);
for (let T = 0.01; T <= 0.5; T += 0.005) { const n = nll(cal, T); if (n < bestN) { bestN = n; bestT = T; } }
const ece = (items: Item[], T: number) => { const bins = Array.from({ length: 5 }, () => ({ n: 0, p: 0, y: 0 })); for (const it of items) { const m = it.ranked[0].r; const z = it.ranked.reduce((s, x) => s + Math.exp((x.r - m) / T), 0); const p = 1 / z; const b = bins[Math.min(4, Math.floor(p * 5))]; b.n++; b.p += p; b.y += +isTruth(it, it.ranked[0].id); } return bins.reduce((a, b) => a + Math.abs(b.p - b.y), 0) / items.length; }; // expected calibration error: sum over bins of |sum p - sum y| / N
console.log(`temperature: shipped 0.100 (NLL ${nll(cal, 0.1).toFixed(3)}, test ${nll(test, 0.1).toFixed(3)}, ECE test ${(100 * ece(test, 0.1)).toFixed(1)} pts, real NLL ${nll(real, 0.1).toFixed(3)}) -> fitted ${bestT.toFixed(3)} (NLL ${bestN.toFixed(3)}, test ${nll(test, bestT).toFixed(3)}, ECE test ${(100 * ece(test, bestT)).toFixed(1)} pts, real NLL ${nll(real, bestT).toFixed(3)})`);

// (b) Mondrian conformal by the mode of the top key
const gap = (it: Item) => it.ranked[0].r - it.ranked.find((x) => isTruth(it, x.id))!.r;
const q1 = conformalQuantile(cal.map(gap), 0.1);
const qm = { major: conformalQuantile(cal.filter((i) => i.ranked[0].id.mode === 'major').map(gap), 0.1), minor: conformalQuantile(cal.filter((i) => i.ranked[0].id.mode === 'minor').map(gap), 0.1) };
const evalSets = (items: Item[], q: (it: Item) => number) => { const by = { major: { n: 0, c: 0, s: 0 }, minor: { n: 0, c: 0, s: 0 } }; for (const it of items) { const g = by[it.ranked[0].id.mode]; const qq = q(it); const set = it.ranked.filter((x) => it.ranked[0].r - x.r <= qq + 1e-12); g.n++; g.c += +set.some((x) => isTruth(it, x.id)); g.s += set.length; } return by; };
const show = (name: string, items: Item[]) => { for (const [lab, f] of [['one q', () => q1], ['per mode', (it: Item) => qm[it.ranked[0].id.mode]]] as const) { const r = evalSets(items, f as (it: Item) => number); console.log(`  ${name.padEnd(10)} ${lab.padEnd(9)} ` + (['major', 'minor'] as const).map((m) => { const g = r[m]; const [lo] = clopperPearson(g.c, g.n); return `top ${m}: coverage ${g.c}/${g.n} (${g.n ? (100 * g.c / g.n).toFixed(0) : '-'}%, >=${(100 * lo).toFixed(0)}%) size ${g.n ? (g.s / g.n).toFixed(2) : '-'}`; }).join('   ')); } };
console.log(`conformal 90 %: one q ${q1.toFixed(3)}; per mode major ${qm.major.toFixed(3)}, minor ${qm.minor.toFixed(3)}`);
show('synthetic', test); show('real', real);
