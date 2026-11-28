// How much evidence does each 5 s window give for the true key against its relative key, and how long would it take to be sure?
//   tsx scripts/eval/evidence.ts --root /folder/with/audio
// Model: per-window evidence d_t = r(true key) - r(relative key) (profile correlation). If d_t had mean mu, std sigma and AR(1) correlation rho,
// the sign of the sum of n windows is right with probability Phi(mu * sqrt(n_eff) / sigma), n_eff = n (1 - rho) / (1 + rho).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { windowChromas } from '../../src/analysis/chroma';
import { extractChromaFeatures, type ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, rankKeys } from '../../src/analysis/key';
import { relativeOf } from '../../src/analysis/theory';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { runPool } from './pool';
import { PROGRESSION_KIND, corpus } from './synth';
import { label, parseKey } from './score';

const args = process.argv.slice(2).filter((a) => a !== '--');
const root = path.resolve(args[args.indexOf('--root') + 1] ?? '.');
const SR = 44100, WIN_S = 5;
const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x: number) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }

export interface Stats { n: number; mu: number; sigma: number; rho: number; neff: number; z: number; pOk: number; secTo95: number | null; frac: number }
export function evidenceStats(d: number[]): Stats {
  const n = d.length, mu = d.reduce((a, b) => a + b, 0) / n;
  const sigma = Math.sqrt(d.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, n - 1)) || 1e-9;
  let num = 0, den = 0; for (let i = 0; i < n; i++) { den += (d[i] - mu) ** 2; if (i) num += (d[i] - mu) * (d[i - 1] - mu); }
  const rho = Math.max(-0.5, Math.min(0.9, den > 0 ? num / den : 0));
  const neff = (n * (1 - rho)) / (1 + rho), z = (mu * Math.sqrt(neff)) / sigma;
  const need = mu > 0 ? Math.ceil((1.645 * sigma / mu) ** 2 * ((1 + rho) / (1 - rho))) : null; // windows for a 95 % chance the sum has the right sign
  return { n, mu, sigma, rho, neff, z, pOk: phi(z), secTo95: need === null ? null : need * WIN_S, frac: d.filter((x) => x > 0).length / n };
}
const d_of = (f: ChromaFeatures, truth: { tonic: number; mode: 'major' | 'minor' }) => {
  const win = Math.max(1, Math.round(WIN_S / f.frameSeconds)), cs = windowChromas(f.chroma, f.energy, win), bs = windowChromas(f.bass, f.energy, win);
  const rel = relativeOf(truth);
  return cs.map((c, i) => { const r = rankKeys(c, bs[i], DEFAULT_KEY_OPTIONS); const at = (k: { tonic: number; mode: string }) => r.find((x) => x.id.tonic === k.tonic && x.id.mode === k.mode)!.r; return at(truth) - at(rel); });
};
const fmt = (s: Stats) => `n ${String(s.n).padStart(2)} windows  mu ${s.mu.toFixed(3).padStart(7)}  sigma ${s.sigma.toFixed(3)}  rho ${s.rho.toFixed(2).padStart(5)}  windows with the right sign ${(100 * s.frac).toFixed(0).padStart(3)}%  ->  P(right after all of them) ${(100 * s.pOk).toFixed(0).padStart(3)}%   time to 95%: ${s.secTo95 === null ? 'never (mu <= 0: the relative key wins on average)' : s.secTo95 + ' s'}`;

console.log('REAL SONGS (truth: the confirmed key; evidence against its relative key)');
const E = await nodeEssentia();
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim())); rows.shift();
for (const [file, title, keyText, , start] of rows) {
  if (!keyText) continue; const truth = parseKey(keyText)!;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '120', '-i', path.join(root, file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (const [name, f] of [['essentia', extractChromaFeatures(E, mono, SR)], ['own', extractChromaOwn(mono, SR)]] as const) console.log(`${title.slice(0, 30).padEnd(31)} ${label(truth).padEnd(8)} ${name.padEnd(8)} ${fmt(evidenceStats(d_of(f, truth)))}`);
}

console.log('\nSYNTHETIC CORPUS (96 clips x 4 windows), pooled by kind of progression, own engine');
const specs = corpus(4, 20, 7000);
const feats = await runPool<ChromaFeatures>('features', specs, { engine: 'own' });
for (const kind of ['decisive', 'ambiguous'] as const) {
  const d: number[] = [];
  feats.forEach((f, i) => { if (PROGRESSION_KIND[specs[i].key.mode][specs[i].progression % 4] === kind) d.push(...d_of(f, specs[i].key)); });
  console.log(`${kind.padEnd(10)} progressions: ${fmt(evidenceStats(d))}`);
}
