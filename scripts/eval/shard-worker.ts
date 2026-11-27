// One worker thread of the parallel evaluator: builds clips, runs a task on each, posts results back.
import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../../src/analysis/pipeline';
import { extractChromaFeatures } from '../../src/analysis/features';
import { extractChromaOwn } from '../../src/engine/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { SR, makeClip, type ClipSpec } from './synth';

const { task, items, opts } = workerData as { task: 'features' | 'analyse'; items: { idx: number; spec: ClipSpec }[]; opts: Record<string, unknown> };
const E = await nodeEssentia();
for (const { idx, spec } of items) {
  const mono = makeClip(spec);
  if (task === 'features') parentPort!.postMessage({ idx, value: opts.engine === 'own' ? extractChromaOwn(mono, SR, () => {}, opts) : extractChromaFeatures(E, mono, SR, () => {}, opts) });
  else parentPort!.postMessage({ idx, value: analyse(E, { left: mono, right: mono, sampleRate: SR, fileName: 'synth', fileDurationSeconds: spec.seconds, fileSampleRate: SR, fileChannels: 1, regionStart: 0 }) });
}
parentPort!.postMessage({ done: true });
