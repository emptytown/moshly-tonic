// Does harmonic function (the order of the chords) fix keys that the notes alone get wrong?
// Re-ranks the 24 keys by  r(key) + lambda * functionScore(key)  and reports exact / family accuracy per data set.
//   tsx scripts/eval/function-lab.ts --root /folder/with/real/audio [--lambdas 0,0.05,0.1,0.2,0.3]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { meanChroma } from '../../src/analysis/chroma';
import { estimateChordsInKey } from '../../src/analysis/chords';
import { extractChromaFeatures, type ChromaFeatures } from '../../src/analysis/features';
import { functionScore, stepsOf, type Step } from '../../src/analysis/function';
import { DEFAULT_KEY_OPTIONS, rankKeys, type KeyOptions } from '../../src/analysis/key';
import { relativeOf, type KeyId } from '../../src/analysis/theory';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { parseKey } from './score';
import { corpus, makeClip, SR } from './synth';
import { PROGS, clip } from './synth-jazz';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(opt('--root', '.')), lambdas = opt('--lambdas', '0,0.05,0.1,0.2,0.3,0.5').split(',').map(Number);
const OPTS: Record<'essentia' | 'own', KeyOptions> = { essentia: DEFAULT_KEY_OPTIONS, own: { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5 } };
const E = await nodeEssentia();

interface Item { set: string; name: string; truth: KeyId; mono: Float32Array }
const items: Item[] = [];
// basic synthetic corpus (progressions the weights were NOT designed for): 1 clip per key and progression kind
for (const s of corpus(2, 20, 99)) items.push({ set: 'basic synth', name: `${s.key.tonic}${s.key.mode}`, truth: s.key, mono: makeClip(s) });
// jazz / classical synthetic
PROGS.forEach((p, pi) => { for (let tonic = 0; tonic < 12; tonic++) if ((tonic + pi) % 3 === 0) items.push({ set: 'jazz/classical synth', name: `${p.id}/${tonic}`, truth: { tonic, mode: p.mode }, mono: clip(p, tonic, 7000 + tonic * 17 + pi, 16, Math.round((((tonic * 37) % 60) - 30))) }); });
// real songs
const rows = fs.readFileSync(path.resolve(opt('--labels', 'scripts/eval/real-labels.csv')), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim()));
for (const [file, title, keyText, , start] of rows) {
  const full = path.join(root, file); if (!keyText || !fs.existsSync(full)) continue;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '150', '-i', full, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  items.push({ set: 'real songs', name: title, truth: parseKey(keyText)!, mono: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) });
}
console.log(`${items.length} items: ${['basic synth', 'jazz/classical synth', 'real songs'].map((s) => `${s} ${items.filter((i) => i.set === s).length}`).join(', ')}`);

type Row = { set: string; name: string; truth: KeyId; r: Map<string, number>; f: Map<string, number> };
const tag = (k: KeyId) => `${k.tonic}${k.mode}`;
for (const engine of ['essentia', 'own'] as const) {
  const data: Row[] = [];
  for (const it of items) {
    const f: ChromaFeatures = engine === 'own' ? extractChromaOwn(it.mono, SR) : extractChromaFeatures(E, it.mono, SR);
    const ranked = rankKeys(meanChroma(f.chroma, f.energy), meanChroma(f.bass, f.energy), OPTS[engine]);
    const steps: Step[] = stepsOf(estimateChordsInKey(f.chroma, f.frameSeconds, ranked[0].id, { offKeyPenalty: 0 }));
    data.push({ set: it.set, name: it.name, truth: it.truth, r: new Map(ranked.map((x) => [tag(x.id), x.r])), f: new Map(ranked.map((x) => [tag(x.id), functionScore(steps, x.id)])) });
  }
  console.log(`\n== ${engine}: key exact / family (key or relative) by lambda`);
  console.log('lambda'.padEnd(8) + ['basic synth', 'jazz/classical synth', 'real songs'].map((s) => s.padStart(22)).join(''));
  for (const lam of lambdas) {
    const cells = ['basic synth', 'jazz/classical synth', 'real songs'].map((set) => {
      const rs = data.filter((d) => d.set === set); let ex = 0, fam = 0;
      for (const d of rs) {
        let best = '', bv = -Infinity; for (const [k, r] of d.r) { const v = r + lam * (d.f.get(k) ?? 0); if (v > bv) { bv = v; best = k; } }
        ex += +(best === tag(d.truth)); fam += +(best === tag(d.truth) || best === tag(relativeOf(d.truth)));
      }
      return `${ex}/${rs.length} (${(100 * ex / rs.length).toFixed(0)}%) fam ${(100 * fam / rs.length).toFixed(0)}%`.padStart(22);
    });
    console.log(String(lam).padEnd(8) + cells.join(''));
  }
}
