import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The app uses MCore through its bridges (@emptytown/mcore/music, /tuner, /acoustics), never through the core, so MCore's
// core can change without breaking the app. Scripts and tests (research tools) may use @emptytown/mcore/core.
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const src = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));
const specs = (f: string) => [...fs.readFileSync(f, 'utf8').matchAll(/from\s*['"](@emptytown\/mcore[^'"]*)['"]|import\(\s*['"](@emptytown\/mcore[^'"]*)['"]\s*\)/g)].map((m) => m[1] ?? m[2]);

describe('MCore in the app', () => {
  it('app code imports MCore only through a bridge', () => {
    const bad = src.flatMap((f) => specs(f).filter((s) => !/^@emptytown\/mcore\/(music|tuner|acoustics)$/.test(s)).map((s) => `${f} -> ${s}`));
    expect(bad).toEqual([]);
  });
  it('MCore is a pinned dependency', () => {
    // one exact version: the package file in vendor/, which exists and is the only MCore there
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')), spec = pkg.dependencies['@emptytown/mcore'];
    expect(spec).toMatch(/^file:vendor\/emptytown-mcore-\d+\.\d+\.\d+\.tgz$/);
    expect(fs.existsSync(spec.slice(5))).toBe(true);
    expect(fs.readdirSync('vendor').filter((f) => f.startsWith('emptytown-mcore-'))).toEqual([spec.slice(12)]);
  });
});
