import type { WorkerRequest, WorkerResponse } from '../worker/analysis.worker';
import type { AnalysisInput, AnalysisResult, Stage } from '../analysis/types';

let worker: Worker | null = null;
let nextId = 1;

/** The worker (and with it the engine and its WASM) is created on the first analysis, never before. */
function getWorker(): Worker {
  worker ??= new Worker(new URL('../worker/analysis.worker.ts', import.meta.url));
  return worker;
}

/** Rejects the running analysis (if any) and replaces the worker. Set by runAnalysis. */
let abortCurrent: (() => void) | null = null;
export const CANCELLED = 'Analysis cancelled.';
export const isCancelled = (e: unknown) => e instanceof Error && e.message === CANCELLED;

/** Stops the running analysis: the worker is terminated (the next analysis starts a fresh one) and the promise rejects with CANCELLED. */
export function cancelAnalysis(): void { abortCurrent?.(); }

export function runAnalysis(input: AnalysisInput, onProgress: (stage: Stage, fraction: number) => void): Promise<AnalysisResult> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const off = () => { if (abortCurrent === abort) abortCurrent = null; w.removeEventListener('message', onMessage); w.removeEventListener('error', onError); w.removeEventListener('messageerror', onBroken); };
    /** A crashed worker may be unusable (engine out of memory, script error): drop it so the next analysis starts a fresh one. */
    const discard = () => { if (worker === w) worker = null; w.terminate(); };
    const onMessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress(m.stage, m.fraction);
      else { off(); m.type === 'result' ? resolve(m.result) : reject(new Error(m.message)); }
    };
    const onError = (e: ErrorEvent) => { off(); discard(); reject(new Error(e.message || 'The analysis worker crashed.')); };
    const onBroken = () => { off(); discard(); reject(new Error('The analysis worker sent a reply this browser could not read.')); };
    const abort = () => { off(); discard(); reject(new Error(CANCELLED)); };
    abortCurrent = abort;
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.addEventListener('messageerror', onBroken);
    const transfer = input.left.buffer === input.right.buffer ? [input.left.buffer] : [input.left.buffer, input.right.buffer];
    const req: WorkerRequest = { id, input };
    try { w.postMessage(req, transfer); } catch (e) { off(); reject(e instanceof Error ? e : new Error('The analysis could not be started.')); }
  });
}
