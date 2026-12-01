import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const src = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));

/** Files that may still mention Essentia. Remove entries as the engine becomes ours; never add one without a reason in docs/provenance.md. */
const ALLOWED = new Set<string>([]); // nothing under src/ may reference the reference extractor any more

describe('provenance: what ships is our own code', () => {
  it('src/mcore never mentions Essentia', () => {
    const offenders = src.filter((f) => f.startsWith('src/mcore/core/') && /essentia/i.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
  it('nothing under src/ references the reference extractor (it is a development oracle only)', () => {
    const refs = src.filter((f) => /essentia/i.test(fs.readFileSync(f, 'utf8')));
    expect(refs.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });
  it('the music-theory and explorer modules are free of Essentia', () => {
    for (const f of ['src/mcore/core/theory.ts', 'src/music/explorer.ts', 'src/mcore/core/chords.ts', 'src/mcore/core/pitch.ts']) expect(/essentia/i.test(fs.readFileSync(f, 'utf8'))).toBe(false);
  });
});
