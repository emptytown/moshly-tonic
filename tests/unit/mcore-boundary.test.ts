import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// MCore (src/mcore, source in emptytown/moshly-modules) is one shared core plus one bridge per app. The rules that keep it
// reusable: core imports nothing from outside core; each bridge imports only core (and itself); no bridge imports another;
// nothing in MCore touches the browser or the runtime. See src/mcore/README.md.
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = walk('src/mcore').filter((f) => /\.ts$/.test(f));
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const importsOf = (f: string) => [...strip(fs.readFileSync(f, 'utf8')).matchAll(/(?:import|export)[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)]
  .map((m) => m[1] ?? m[2] ?? m[3]).map((spec) => ({ spec, to: spec.startsWith('.') ? path.normalize(path.join(path.dirname(f), spec)) : spec }));
const bridges = fs.readdirSync('src/mcore/bridges');

describe('MCore boundary (one core, independent bridges)', () => {
  it('has a core and a bridge for Tonic and for Hz', () => {
    expect(files.filter((f) => f.startsWith('src/mcore/core/')).length).toBeGreaterThan(10);
    expect(bridges.sort()).toEqual(['hz', 'tonic']);
  });
  it('core imports only from core: no packages, no bridges, no app code', () => {
    const bad = files.filter((f) => f.startsWith('src/mcore/core/')).flatMap((f) => importsOf(f).filter((i) => !i.to.startsWith('src/mcore/core')).map((i) => `${f} -> ${i.spec}`));
    expect(bad).toEqual([]);
  });
  it('each bridge imports only core and itself, never another bridge', () => {
    const bad: string[] = [];
    for (const b of bridges) for (const f of files.filter((x) => x.startsWith(`src/mcore/bridges/${b}/`)))
      for (const i of importsOf(f)) if (!i.to.startsWith('src/mcore/core') && !i.to.startsWith(`src/mcore/bridges/${b}`)) bad.push(`${f} -> ${i.spec}`);
    expect(bad).toEqual([]);
  });
  it("Tonic's result shape lives in its bridge, not in the core", () => {
    const core = strip(fs.readFileSync('src/mcore/core/types.ts', 'utf8'));
    expect(core).not.toMatch(/AnalysisResult|AnalysisInput/);
    expect(fs.readFileSync('src/mcore/bridges/tonic/types.ts', 'utf8')).toMatch(/export interface AnalysisResult/);
  });
  it('the top index only gathers core and the bridges', () => {
    expect(importsOf('src/mcore/index.ts').every((i) => i.to.startsWith('src/mcore/'))).toBe(true);
  });
  it('touches no browser or runtime global: no DOM, storage, network, workers, audio devices', () => {
    // `window` is also an FFT window in this folder, so only the member access of the globals counts
    const banned = /\b(?:window|document|navigator|globalThis|process)\s*\.|\b(?:localStorage|sessionStorage|AudioContext|OfflineAudioContext|XMLHttpRequest|WebSocket|indexedDB)\b|\bfetch\s*\(|new\s+Worker\b|\bpostMessage\s*\(|\brequire\s*\(/;
    expect(files.filter((f) => banned.test(strip(fs.readFileSync(f, 'utf8'))))).toEqual([]);
  });
  it('the app side re-exports are thin: src/analysis modules moved into MCore core are one-line shims', () => {
    for (const f of ['calibration', 'chords', 'classify', 'conformal', 'function', 'key', 'theory', 'chroma']) {
      const body = strip(fs.readFileSync(`src/analysis/${f}.ts`, 'utf8')).trim();
      expect(body).toMatch(/^export \* from '\.\.\/mcore\/core\/[a-z]+';$/);
    }
    // types: the core's (ChromaFeatures) and the Tonic bridge's (AnalysisInput, AnalysisResult)
    expect(strip(fs.readFileSync('src/analysis/types.ts', 'utf8')).trim()).toBe("export * from '../mcore/core/types';\nexport * from '../mcore/bridges/tonic/types';");
  });
});
