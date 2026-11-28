import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const src = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));

/** Files that may still mention Essentia. Remove entries as the engine becomes ours; never add one without a reason in docs/provenance.md. */
const ALLOWED = new Set([
  'src/analysis/conformal.ts', 'src/analysis/constants.ts', 'src/analysis/features.ts', 'src/analysis/key.ts', 'src/analysis/pipeline.ts', 'src/analysis/types.ts', 'src/env.d.ts',
  'src/worker/analysis.worker.ts', 'src/worker/document-shim.ts', 'src/worker/essentia-loader.ts',
]);

describe('provenance: what ships is our own code', () => {
  it('src/engine never mentions Essentia', () => {
    const offenders = src.filter((f) => f.startsWith('src/engine/') && /essentia/i.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
  it('the set of files that reference Essentia does not grow', () => {
    const refs = src.filter((f) => /essentia/i.test(fs.readFileSync(f, 'utf8')));
    expect(refs.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });
  it('the music-theory and explorer modules are free of Essentia', () => {
    for (const f of ['src/analysis/theory.ts', 'src/music/explorer.ts', 'src/analysis/chords.ts', 'src/analysis/chroma.ts']) expect(/essentia/i.test(fs.readFileSync(f, 'utf8'))).toBe(false);
  });
});
