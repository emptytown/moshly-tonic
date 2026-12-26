import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stopped: string[] = [];
class FakeRecorder {
  static isTypeSupported = () => false; // Safari-like: nothing advertised, the browser picks (mp4)
  state = 'inactive'; mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null;
  constructor(public stream: unknown, public opts?: { mimeType?: string }) {}
  start() { this.state = 'recording'; this.ondataavailable?.({ data: new Blob(['x']) }); }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['y']) }); this.onstop?.(); }
}
class FakeContext {
  createAnalyser() { return { fftSize: 0, getFloatTimeDomainData() {} }; }
  createMediaStreamSource() { return { connect() {} }; }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createMediaStreamDestination() { return { stream: {} }; }
  close() { stopped.push('ctx'); return Promise.resolve(); }
}

describe('startRecording', () => {
  beforeEach(() => {
    vi.useFakeTimers(); stopped.length = 0;
    const track = { stop: () => stopped.push('track') };
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) } });
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('AudioContext', FakeContext);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('calls onLimit at exactly 5 minutes, not before', async () => {
    const { startRecording, MAX_RECORD_SECONDS } = await import('../../src/audio/record');
    expect(MAX_RECORD_SECONDS).toBe(300);
    const onLimit = vi.fn();
    const r = await startRecording(onLimit);
    vi.advanceTimersByTime(299_999); expect(onLimit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(onLimit).toHaveBeenCalledTimes(1);
    const out = await r.stop();
    expect(out.mime).toBe('audio/mp4'); // no mime was passed to MediaRecorder: the browser's own default is used
    expect(stopped).toEqual(expect.arrayContaining(['track', 'ctx']));
  });

  it('ends the take when the microphone is unplugged', async () => {
    const { startRecording } = await import('../../src/audio/record');
    const onLimit = vi.fn();
    const r = await startRecording(onLimit);
    const [track] = (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks();
    track.onended?.(new Event('ended')); expect(onLimit).toHaveBeenCalledTimes(1);
    r.cancel();
  });

  it('cancel releases the microphone and the limit timer', async () => {
    const { startRecording } = await import('../../src/audio/record');
    const onLimit = vi.fn();
    const r = await startRecording(onLimit);
    r.cancel();
    expect(stopped).toContain('track');
    vi.advanceTimersByTime(400_000); expect(onLimit).not.toHaveBeenCalled();
  });
});
