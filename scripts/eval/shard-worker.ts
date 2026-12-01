// One worker thread of the parallel evaluator: builds clips, runs a task on each, posts results back.
import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../oracle/pipeline';
import { extractChromaFeatures } from '../oracle/features';
import { analyse as engineAnalyse } from '../../src/mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { nodeEssentia } from '../../tests/helpers/essentia-node';
import { SR, makeClip, type ClipSpec } from './synth';

const { task, items, opts } = workerData as { task: 'features' | 'analyse'; items: { idx: number; spec: ClipSpec }[]; opts: Record<string, unknown> };
const E = await nodeEssentia();
for (const { idx, spec } of items) {
  const mono = makeClip(spec);
  if (task === 'features') parentPort!.postMessage({ idx, value: opts.engine === 'own' ? extractChromaOwn(mono, SR, () => {}, opts) : extractChromaFeatures(E, mono, SR, () => {}, opts) });
  else {
    const input = { left: mono, right: mono, sampleRate: SR, fileName: 'synth', fileDurationSeconds: spec.seconds, fileSampleRate: SR, fileChannels: 1, regionStart: 0 };
    // the shipped MCore unless the reference pipeline is asked for
    parentPort!.postMessage({ idx, value: opts.engine === 'essentia' ? analyse(E, input) : engineAnalyse(input) });
  }
}
parentPort!.postMessage({ done: true });
