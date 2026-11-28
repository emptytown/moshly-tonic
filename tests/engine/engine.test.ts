// Contract tests of the shared Tonic engine (engine/). Apps that vendor it (Hz) run their own tests on top.
import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ENGINE_VERSION, PitchEngine, RING_SIZE } from '../../engine/src/index';
import { nodeEssentia } from '../helpers/essentia-node';
import { lastN, pluck } from '../helpers/pluck';

let E: Awaited<ReturnType<typeof nodeEssentia>>;
beforeAll(async () => { E = await nodeEssentia(); });
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

it('engine version matches engine/package.json', () => {
  expect(JSON.parse(fs.readFileSync('engine/package.json', 'utf8')).version).toBe(ENGINE_VERSION);
});

describe.each([44100, 48000])('PitchEngine at %i Hz', (sr) => {
  it('reads bass and guitar strings within 1 cent (B0 to E4)', () => {
    const engine = new PitchEngine(E, sr);
    for (const hz of [30.87, 41.2, 55, 82.41, 110, 146.83, 196, 246.94, 329.63]) {
      const r = engine.analyse(lastN(pluck(hz, 0.5, sr, { noise: 0.01 }), RING_SIZE));
      expect(r.voiced).toBe(true);
      expect(Math.abs(cents(r.hz, hz)), `${hz} Hz`).toBeLessThan(1);
    }
  });
  it('reports silence as unvoiced', () => {
    expect(new PitchEngine(E, sr).analyse(new Float32Array(RING_SIZE)).voiced).toBe(false);
  });
});
