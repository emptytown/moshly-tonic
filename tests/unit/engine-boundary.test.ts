import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The Tonic Engine (src/engine) is a library other Moshly apps copy whole. It must not lean on anything outside its folder
// or on the browser: that is what makes it reusable (a Web Worker, Node, another app's UI). See src/engine/README.md.
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = walk('src/engine').filter((f) => /\.ts$/.test(f));
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('Tonic Engine boundary', () => {
  it('has the files we expect (guards against an empty glob)', () => { expect(files.length).toBeGreaterThan(10); expect(files).toContain('src/engine/index.ts'); });
  it('imports only from inside src/engine: no packages, no app code', () => {
    const bad: string[] = [];
    for (const f of files) for (const m of strip(fs.readFileSync(f, 'utf8')).matchAll(/(?:import|export)[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1] ?? m[2] ?? m[3];
      const resolved = spec.startsWith('.') ? path.normalize(path.join(path.dirname(f), spec)) : spec;
      if (!resolved.startsWith('src/engine')) bad.push(`${f} -> ${spec}`);
    }
    expect(bad).toEqual([]);
  });
  it('touches no browser or runtime global: no DOM, storage, network, workers, audio devices', () => {
    // `window` is also an FFT window in this folder, so only the member access of the globals counts
    const banned = /\b(?:window|document|navigator|globalThis|process)\s*\.|\b(?:localStorage|sessionStorage|AudioContext|OfflineAudioContext|XMLHttpRequest|WebSocket|indexedDB)\b|\bfetch\s*\(|new\s+Worker\b|\bpostMessage\s*\(|\brequire\s*\(/;
    const offenders = files.filter((f) => banned.test(strip(fs.readFileSync(f, 'utf8'))));
    expect(offenders).toEqual([]);
  });
  it('the app side re-exports are thin: src/analysis modules moved into the engine are one-line shims', () => {
    for (const f of ['calibration', 'chords', 'classify', 'conformal', 'function', 'key', 'theory', 'chroma', 'types']) {
      const body = strip(fs.readFileSync(`src/analysis/${f}.ts`, 'utf8')).trim();
      expect(body).toMatch(/^export \* from '\.\.\/engine\/[a-z]+';$/);
    }
  });
});
