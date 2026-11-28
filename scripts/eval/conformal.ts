// Fit and check the conformal prediction sets for the key.
//   pnpm eval:conformal --root /folder/with/real/audio [--no-write]
// Calibration: two synthetic corpora (different seeds). Test: a third synthetic corpus and every real song in real-labels.csv.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { conformalQuantile, predictionSet } from '../../src/analysis/conformal';
import { meanChroma } from '../../src/analysis/chroma';
import { extractChromaFeatures, type ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, rankKeys, type KeyOptions } from '../../src/analysis/key';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { runPool } from './pool';
import { label, parseKey } from './score';
import { corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const root = path.resolve(args[args.indexOf('--root') + 1] ?? '.');
const ALPHA = 0.1, SR = 44100;
const OPTS: Record<'essentia' | 'own', KeyOptions> = { essentia: DEFAULT_KEY_OPTIONS, own: { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5 } };
const rank = (f: ChromaFeatures, o: KeyOptions) => rankKeys(meanChroma(f.chroma, f.energy), meanChroma(f.bass, f.energy), o);
const gap = (r: ReturnType<typeof rankKeys>, truth: { tonic: number; mode: string }) => r[0].r - r.find((x) => x.id.tonic === truth.tonic && x.id.mode === truth.mode)!.r;
const E = await nodeEssentia();
const final: Record<string, number> = {};

for (const engine of ['essentia', 'own'] as const) {
  const ext = async (seed: number) => { const specs = corpus(4, 20, seed); const f = await runPool<ChromaFeatures>('features', specs, engine === 'own' ? { engine: 'own' } : {}); return { specs, f }; };
  const [c1, c2, test] = [await ext(7000), await ext(123), await ext(0)];
  const cal = [c1, c2].flatMap((c) => c.f.map((f, i) => gap(rank(f, OPTS[engine]), c.specs[i].key)));
  const q = conformalQuantile(cal, ALPHA); final[engine] = q;
  const evalSet = (c: typeof test) => { let cover = 0, size = 0; c.f.forEach((f, i) => { const r = rank(f, OPTS[engine]); const set = predictionSet(r, q); size += set.length; cover += +set.some((x) => x.id.tonic === c.specs[i].key.tonic && x.id.mode === c.specs[i].key.mode); }); return { cov: cover / c.f.length, size: size / c.f.length, n: c.f.length }; };
  const t = evalSet(test);
  console.log(`\n== ${engine}: q(alpha=${ALPHA}) = ${q.toFixed(3)}  (${cal.length} calibration clips; exact top-1 right in ${(100 * cal.filter((g) => g === 0).length / cal.length).toFixed(0)}% of them)`);
  console.log(`   synthetic test corpus: coverage ${(100 * t.cov).toFixed(1)}% (target >= ${100 * (1 - ALPHA)}%)   mean set size ${t.size.toFixed(2)}   (${t.n} clips)`);

  const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim())); rows.shift();
  let cov = 0, n = 0, size = 0;
  for (const [file, title, keyText, , start] of rows) {
    if (!keyText) continue;
    const truth = parseKey(keyText)!;
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '60', '-i', path.join(root, file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
    const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const f = engine === 'own' ? extractChromaOwn(mono, SR) : extractChromaFeatures(E, mono, SR);
    const r = rank(f, OPTS[engine]), set = predictionSet(r, q), hit = set.some((x) => x.id.tonic === truth.tonic && x.id.mode === truth.mode);
    n++; cov += +hit; size += set.length;
    console.log(`   real  ${title.slice(0, 28).padEnd(29)} truth ${label(truth).padEnd(8)} set {${set.map((x) => label(x.id)).join(', ')}}  ${hit ? 'covered' : 'MISSED'}   gap to truth ${gap(r, truth).toFixed(3)}`);
  }
  console.log(`   real songs: coverage ${cov}/${n}, mean set size ${(size / n).toFixed(2)}`);
}
if (!args.includes('--no-write')) {
  const p = path.resolve('src/analysis/conformal.ts');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/export const CONFORMAL_Q = \{[^}]*\};/, `export const CONFORMAL_Q = { essentia: ${final.essentia.toFixed(3)}, own: ${final.own.toFixed(3)} };`));
  console.log('\nwrote src/analysis/conformal.ts');
}
