import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const src = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));

/** Files that may still mention Essentia. Remove entries as the engine becomes ours; never add one (provenance: MCore docs/research/provenance.md). */
const ALLOWED = new Set<string>([]); // nothing under src/ may reference the reference extractor any more

describe('provenance: what ships is our own code', () => {
  it('MCore comes from the package, not a copy: no src/mcore folder (MCore checks its own provenance)', () => {
    expect(fs.existsSync('src/mcore')).toBe(false);
  });
  it('nothing under src/ references the reference extractor (it is a development oracle only)', () => {
    const refs = src.filter((f) => /essentia/i.test(fs.readFileSync(f, 'utf8')));
    expect(refs.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });
  it('the explorer is free of Essentia', () => {
    for (const f of ['src/music/explorer.ts']) expect(/essentia/i.test(fs.readFileSync(f, 'utf8'))).toBe(false);
  });
});
