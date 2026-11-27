import type { WorkerRequest, WorkerResponse } from '../worker/analysis.worker';
import type { AnalysisInput, AnalysisResult, Stage } from '../analysis/types';

let worker: Worker | null = null;
let nextId = 1;

/** The worker (and with it the engine and its WASM) is created on the first analysis, never before. */
function getWorker(): Worker {
  worker ??= new Worker(new URL('../worker/analysis.worker.ts', import.meta.url));
  return worker;
}

export function runAnalysis(input: AnalysisInput, onProgress: (stage: Stage, fraction: number) => void): Promise<AnalysisResult> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const onMessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress(m.stage, m.fraction);
      else { w.removeEventListener('message', onMessage); w.removeEventListener('error', onError); m.type === 'result' ? resolve(m.result) : reject(new Error(m.message)); }
    };
    const onError = (e: ErrorEvent) => { w.removeEventListener('message', onMessage); w.removeEventListener('error', onError); reject(new Error(e.message || 'The analysis worker crashed.')); };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    const transfer = input.left.buffer === input.right.buffer ? [input.left.buffer] : [input.left.buffer, input.right.buffer];
    const req: WorkerRequest = { id, input };
    w.postMessage(req, transfer);
  });
}
