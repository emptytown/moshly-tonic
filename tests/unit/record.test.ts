import { describe, expect, it } from 'vitest';
import { extensionOf, micErrorMessage, pickMime } from '../../src/audio/record';

describe('recording helpers', () => {
  it('prefers WebM/Opus, falls back to MP4 (Safari) and returns undefined when nothing is supported', () => {
    expect(pickMime(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickMime((m) => m === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMime(() => false)).toBeUndefined();
  });
  it('names the file by its container', () => {
    expect(extensionOf('audio/mp4')).toBe('m4a');
    expect(extensionOf('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionOf('audio/ogg;codecs=opus')).toBe('ogg');
  });
  it('explains the usual microphone failures in plain words', () => {
    expect(micErrorMessage(new DOMException('x', 'NotAllowedError'))).toMatch(/blocked/);
    expect(micErrorMessage(new DOMException('x', 'NotFoundError'))).toMatch(/No microphone/);
    expect(micErrorMessage(new DOMException('x', 'NotReadableError'))).toMatch(/in use/);
    expect(micErrorMessage(new Error('?'))).toMatch(/could not start/);
  });
});

describe('recording level', () => {
  it('the live meter is on a decibel scale: -30 dBFS shows half', async () => {
    const { levelOf } = await import('../../src/audio/record');
    expect(levelOf(10 ** (-30 / 20))).toBeCloseTo(0.5, 6);
    expect(levelOf(0)).toBe(0); expect(levelOf(1)).toBe(1);
  });
});
