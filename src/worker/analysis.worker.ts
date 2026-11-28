import { analyse } from '../engine/analyse';
import type { AnalysisInput, AnalysisResult, Stage } from '../engine/types';

export type WorkerRequest = { id: number; input: AnalysisInput };
export type WorkerResponse =
  | { id: number; type: 'progress'; stage: Stage; fraction: number }
  | { id: number; type: 'result'; result: AnalysisResult }
  | { id: number; type: 'error'; message: string };

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

/** The Tonic Engine runs here, off the main thread. Plain TypeScript: nothing to download or start. */
self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const { id, input } = ev.data;
  try {
    const result = analyse(input, (stage, fraction) => post({ id, type: 'progress', stage, fraction }), { notes: true });
    post({ id, type: 'result', result });
  } catch (e) {
    post({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
