// Try variants of the own chroma front-end on the real songs and on a held-out synthetic corpus.
//   tsx scripts/eval/own-variants.ts --root /folder/with/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { meanChroma } from '../../src/analysis/chroma';
import { CONFORMAL_Q } from '../../src/analysis/conformal';
import type { ChromaFeatures } from '../../src/analysis/features';
import { DEFAULT_KEY_OPTIONS, rankKeys, type KeyOptions } from '../../src/analysis/key';
import { extractChromaOwn, type OwnChromaOptions } from '../../src/engine/chroma';
import { runPool } from './pool';
import { label, mirexScore, parseKey } from './score';
import { corpus } from './synth';

const args = process.argv.slice(2).filter((a) => a !== '--');
const root = path.resolve(args[args.indexOf('--root') + 1] ?? '.'), SR = 44100;
const BASS = Number(process.env.BASS_WEIGHT ?? DEFAULT_KEY_OPTIONS.bassWeight);
const KEY: KeyOptions = { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, bassWeight: BASS, conformalQ: CONFORMAL_Q.own };
const VARIANTS: Record<string, Partial<OwnChromaOptions>> = {
  'base': {}, ...(process.env.ONLY_BASE ? {} : {}), 'harmonics 5': { harmonics: 5 }, 'harmonics 4': { harmonics: 4 }, 'tolerance 25 c': { toleranceCents: 25 },
  'notes 10, stop .05': { maxNotes: 10, stopRatio: 0.05 }, 'fft 16384': { fftSize: 16384, hop: 4096 }, 'fft 16384 + h5': { fftSize: 16384, hop: 4096, harmonics: 5 },
  'rolloff 0.25': { rolloff: 0.25 }, 'single partial 1.0': { singlePartialFactor: 1 }, 'peak floor .005': { peakFloor: 0.005 },
};
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim())); rows.shift();
const songs = rows.filter((r) => r[2]).map(([file, title, keyText, , start]) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '60', '-i', path.join(root, file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return { title: title.split(' - ')[1]?.slice(0, 14) ?? title.slice(0, 14), truth: parseKey(keyText)!, mono: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) };
});
const specs = corpus(4, 20, 7000);
console.log(`(bass weight ${BASS})`); console.log(`variant`.padEnd(20), 'real keys right'.padEnd(16), 'MIREX'.padEnd(6), 'set covers/size'.padEnd(16), 'synthetic exact', ' wrong real songs');
for (const [name, o] of Object.entries(process.env.ONLY_BASE ? { base: {} } : VARIANTS)) {
  let ok = 0, mirex = 0, cover = 0, size = 0; const wrong: string[] = [];
  for (const s of songs) {
    const f = extractChromaOwn(s.mono, SR, () => {}, o), r = rankKeys(meanChroma(f.chroma, f.energy), meanChroma(f.bass, f.energy), KEY);
    const g = r[0].id, hit = g.tonic === s.truth.tonic && g.mode === s.truth.mode;
    ok += +hit; mirex += mirexScore(s.truth, g); if (!hit) wrong.push(`${s.title} (${label(g)})`);
    const set = r.filter((x, i) => i === 0 || r[0].r - x.r <= CONFORMAL_Q.own); cover += +set.some((x) => x.id.tonic === s.truth.tonic && x.id.mode === s.truth.mode); size += set.length;
  }
  const feats = await runPool<ChromaFeatures>('features', specs, { engine: 'own', ...o });
  const synth = feats.filter((f, i) => { const r = rankKeys(meanChroma(f.chroma, f.energy), meanChroma(f.bass, f.energy), KEY)[0].id; return r.tonic === specs[i].key.tonic && r.mode === specs[i].key.mode; }).length / feats.length;
  console.log(name.padEnd(20), `${ok}/${songs.length}`.padEnd(16), `${(100 * mirex / songs.length).toFixed(0)}%`.padEnd(6), `${cover}/${songs.length}  ${(size / songs.length).toFixed(2)}`.padEnd(16), `${(100 * synth).toFixed(1)}%`.padEnd(15), wrong.join('; '));
}
