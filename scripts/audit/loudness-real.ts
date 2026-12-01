/** Cross-check src/mcore/core/loudness.ts against an independent BS.1770 implementation (Essentia LoudnessEBUR128, used here as a test oracle only) on real files. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { integratedLoudness } from '../../src/mcore/core/loudness';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
const root = process.argv[2], SR = 44100, E = await nodeEssentia();
for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.wav')).slice(0, 6)) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-t', '90', '-i', path.join(root, f), '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), L = new Float32Array(x.length / 2), R = new Float32Array(x.length / 2);
  for (let i = 0; i < L.length; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; }
  const mine = integratedLoudness(L, R, SR), o = E.LoudnessEBUR128(E.arrayToVector(L), E.arrayToVector(R), 0.1, SR, true);
  console.log(f.padEnd(34), 'engine', mine?.toFixed(2), ' reference', o.integratedLoudness.toFixed(2), ' diff', (mine! - o.integratedLoudness).toFixed(3), 'LU');
}
