import { describe, expect, it } from 'vitest';
import { clampView } from '../../src/ui/Waveform';

describe('clampView', () => {
  it('never shows more than the file, even for a one-shot shorter than the minimum span', () => {
    expect(clampView({ start: 0, end: 0.1 }, 0.3)).toEqual({ start: 0, end: 0.3 });
    expect(clampView({ start: -5, end: 9 }, 0.3)).toEqual({ start: 0, end: 0.3 });
  });
  it('keeps the usual limits on longer files', () => {
    expect(clampView({ start: 3, end: 3.2 }, 60)).toEqual({ start: 3, end: 4 });
    expect(clampView({ start: 59.5, end: 70 }, 60)).toEqual({ start: 49.5, end: 60 });
    expect(clampView({ start: 58, end: 59 }, 60)).toEqual({ start: 58, end: 59 });
    expect(clampView({ start: 59.9, end: 60.9 }, 60)).toEqual({ start: 59, end: 60 });
  });
});
