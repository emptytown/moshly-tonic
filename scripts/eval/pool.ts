import os from 'node:os';
import { Worker } from 'node:worker_threads';
import type { ClipSpec } from './synth';

/** Runs `task` over all specs on `threads` worker threads (default: one per CPU, max 4). Results keep the input order. */
export async function runPool<T>(task: 'features' | 'analyse', specs: ClipSpec[], opts: Record<string, unknown> = {}, threads = Math.min(4, os.cpus().length)): Promise<T[]> {
  const out: T[] = new Array(specs.length);
  const shards: { idx: number; spec: ClipSpec }[][] = Array.from({ length: threads }, () => []);
  specs.forEach((spec, idx) => shards[idx % threads].push({ idx, spec }));
  await Promise.all(shards.filter((s) => s.length).map((items) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./shard-worker.ts', import.meta.url), { workerData: { task, items, opts } });
    w.on('message', (m: { idx?: number; value?: T; done?: boolean }) => { if (m.done) resolve(); else out[m.idx!] = m.value as T; });
    w.on('error', reject);
    w.on('exit', (c) => { if (c !== 0) reject(new Error(`worker exited ${c}`)); });
  })));
  return out;
}
