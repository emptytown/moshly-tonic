import '../../audio-core/src/document-shim'; // must stay the first import
import { analyse } from '../analysis/pipeline';
import type { AnalysisInput, AnalysisResult, Stage } from '../analysis/types';
import { loadEssentia } from '../../audio-core/src/loader';

export type WorkerRequest = { id: number; input: AnalysisInput };
export type WorkerResponse =
  | { id: number; type: 'progress'; stage: Stage; fraction: number }
  | { id: number; type: 'result'; result: AnalysisResult }
  | { id: number; type: 'error'; message: string };

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const { id, input } = ev.data;
  try {
    post({ id, type: 'progress', stage: 'loading-engine', fraction: 0 });
    const E = await loadEssentia();
    post({ id, type: 'progress', stage: 'loading-engine', fraction: 1 });
    const result = analyse(E, input, (stage, fraction) => post({ id, type: 'progress', stage, fraction }));
    post({ id, type: 'result', result });
  } catch (e) {
    post({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
