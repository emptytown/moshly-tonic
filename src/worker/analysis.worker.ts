import { analyse } from '../mcore/bridges/tonic/analyse';
import { extractChromaOwn } from '../mcore/core/chroma';
import type { ChromaFeatures } from '../mcore/core/types';
import type { AnalysisInput, AnalysisResult, Stage } from '../mcore/bridges/tonic/types';

/** An analysis of one region, or the features of the whole file (for the viability of any selection, answered on the page). */
export type WorkerRequest = { id: number; input: AnalysisInput } | { id: number; features: { mono: Float32Array; sampleRate: number } };
export type WorkerResponse =
  | { id: number; type: 'progress'; stage: Stage; fraction: number }
  | { id: number; type: 'result'; result: AnalysisResult }
  | { id: number; type: 'features'; features: ChromaFeatures }
  | { id: number; type: 'error'; message: string };

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

/** MCore runs here, off the main thread. Plain TypeScript: nothing to download or start. */
self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const { id } = ev.data;
  try {
    if ('features' in ev.data) { post({ id, type: 'features', features: extractChromaOwn(ev.data.features.mono, ev.data.features.sampleRate) }); return; }
    const { input } = ev.data;
    const result = analyse(input, (stage, fraction) => post({ id, type: 'progress', stage, fraction }), { notes: true });
    post({ id, type: 'result', result });
  } catch (e) {
    post({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
