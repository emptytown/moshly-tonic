// Can the app say, for any region the user selects, how likely the key analysis of THAT region is to be right?
// Features are computed once for the whole file; every selection is then answered from the stored frames (the ARA idea: analyse once, query anywhere).
//   tsx scripts/eval/selection-viability.ts --root /folder/with/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { meanChroma, windowChromas } from '../../src/analysis/chroma';
import { CONFORMAL_Q } from '../../src/analysis/conformal';
import { extractChromaFeatures, type ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, estimateKey, type KeyOptions } from '../../src/analysis/key';
import { relativeOf } from '../../src/analysis/theory';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { runPool } from './pool';
import { label, parseKey } from './score';
import { corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const root = path.resolve(args[args.indexOf('--root') + 1] ?? '.');
const SR = 44100, LENGTHS = [5, 10, 20, 40];
const OPTS: Record<'essentia' | 'own', KeyOptions> = { essentia: DEFAULT_KEY_OPTIONS, own: { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own } };

interface Pt { len: number; conf: number; famConf: number; exact: boolean; fam: boolean; inSet: boolean; setSize: number; song: string }
function selections(f: ChromaFeatures, truth: { tonic: number; mode: 'major' | 'minor' }, engine: 'essentia' | 'own', song: string, stride: number): Pt[] {
  const out: Pt[] = [], per = (s: number) => Math.round(s / f.frameSeconds), total = f.chroma.length, rel = relativeOf(truth);
  for (const len of LENGTHS) for (let a = 0; a + per(len) <= total; a += per(stride)) {
    const b = a + per(len), w = f.energy.slice(a, b), c = f.chroma.slice(a, b), bs = f.bass.slice(a, b), win = per(5);
    const k = estimateKey(meanChroma(c, w), 5, { bass: meanChroma(bs, w), windows: len >= 10 ? windowChromas(c, w, win) : undefined, bassWindows: len >= 10 ? windowChromas(bs, w, win) : undefined }, OPTS[engine]);
    const top = k.candidates[0];
    out.push({ len, conf: k.confidence, famConf: k.family.confidence, exact: top.tonic === truth.tonic && top.mode === truth.mode, fam: k.family.keys.includes(label(truth)) || k.family.keys.includes(label(rel)) && false, inSet: k.set.keys.includes(label(truth)), setSize: k.set.keys.length, song });
    out[out.length - 1].fam = k.family.keys.includes(label(truth));
  }
  return out;
}
const summarise = (pts: Pt[], by: (p: Pt) => string | number, title: string) => {
  console.log(`\n${title}\n  group      n   predicted exact | observed exact   predicted notes | observed notes   set covers   mean set size`);
  const groups = [...new Set(pts.map(by))];
  for (const g of groups) { const s = pts.filter((p) => by(p) === g), m = (f: (p: Pt) => number) => s.reduce((a, p) => a + f(p), 0) / s.length; console.log(`  ${String(g).padEnd(10)} ${String(s.length).padStart(3)}   ${(100 * m((p) => p.conf)).toFixed(0).padStart(8)}%  |  ${(100 * m((p) => +p.exact)).toFixed(0).padStart(5)}%        ${(100 * m((p) => p.famConf)).toFixed(0).padStart(8)}%  |  ${(100 * m((p) => +p.fam)).toFixed(0).padStart(5)}%       ${(100 * m((p) => +p.inSet)).toFixed(0).padStart(5)}%      ${m((p) => p.setSize).toFixed(2)}`); }
};

const E = await nodeEssentia();
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim())); rows.shift();
for (const engine of ['essentia', 'own'] as const) {
  const real: Pt[] = [];
  for (const [file, title, keyText, , start] of rows) {
    if (!keyText) continue;
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '120', '-i', path.join(root, file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
    const mono = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    real.push(...selections(engine === 'own' ? extractChromaOwn(mono, SR) : extractChromaFeatures(E, mono, SR), parseKey(keyText)!, engine, title.split(' - ')[1]?.slice(0, 22) ?? title.slice(0, 22), 5));
  }
  console.log(`\n################ ${engine.toUpperCase()}: REAL SONGS (selections taken every 5 s; overlapping selections are NOT independent, ${new Set(real.map((p) => p.song)).size} songs)`);
  summarise(real, (p) => `${p.len} s`, 'By selection length');
  summarise(real.filter((p) => p.len === 20), (p) => p.song, 'By song, 20 s selections');
}
const specs = corpus(4, 20, 7000);
for (const engine of ['essentia', 'own'] as const) {
  const f = await runPool<ChromaFeatures>('features', specs, engine === 'own' ? { engine: 'own' } : {});
  const pts = f.flatMap((x, i) => selections(x, specs[i].key, engine, 'synthetic', 5).filter((p) => p.len <= 20));
  summarise(pts, (p) => `${p.len} s`, `################ ${engine.toUpperCase()}: SYNTHETIC (96 clips, sub-selections of 5/10/20 s)`);
}
