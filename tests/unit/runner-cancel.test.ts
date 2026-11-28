import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static all: FakeWorker[] = [];
  terminated = false;
  listeners = new Map<string, Set<(e: unknown) => void>>();
  constructor() { FakeWorker.all.push(this); }
  addEventListener(t: string, f: (e: unknown) => void) { (this.listeners.get(t) ?? this.listeners.set(t, new Set()).get(t)!).add(f); }
  removeEventListener(t: string, f: (e: unknown) => void) { this.listeners.get(t)?.delete(f); }
  postMessage() {}
  terminate() { this.terminated = true; }
}

const input = () => { const a = new Float32Array(8); return { left: a, right: a, sampleRate: 44100, fileName: 'x.wav', fileDurationSeconds: 1, fileSampleRate: 44100, fileChannels: 1, regionStart: 0 } as never; };

describe('cancelAnalysis', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); FakeWorker.all = []; });

  it('terminates the worker, rejects with the cancelled message and starts a fresh worker next time', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { runAnalysis, cancelAnalysis, isCancelled } = await import('../../src/audio/runner');
    const p = runAnalysis(input(), () => {});
    cancelAnalysis();
    await expect(p).rejects.toSatisfy(isCancelled);
    expect(FakeWorker.all[0].terminated).toBe(true);
    void runAnalysis(input(), () => {}).catch(() => {});
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1].terminated).toBe(false);
  });

  it('does nothing when no analysis is running', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { cancelAnalysis } = await import('../../src/audio/runner');
    expect(() => cancelAnalysis()).not.toThrow();
  });
});

describe('makeContext', () => {
  it('falls back to the default rate when the browser rejects the sampleRate', async () => {
    const { makeContext } = await import('../../src/audio/decode');
    const calls: unknown[] = [];
    class Picky { constructor(o?: { sampleRate?: number }) { calls.push(o); if (o?.sampleRate) throw new DOMException('no', 'NotSupportedError'); } }
    const c = makeContext(Picky as never);
    expect(c).toBeInstanceOf(Picky);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toBeUndefined();
  });
});
