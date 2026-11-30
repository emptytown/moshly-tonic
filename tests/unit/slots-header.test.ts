import { describe, expect, it } from 'vitest';
import { sniffHeader } from '../../src/audio/header';
import { validateFile } from '../../src/audio/decode';
import { addSlot, clampRegion, fmtTime, loadSlots, removeSlot, renameSlot, shiftRegion, updateSlot } from '../../src/state/slots';

describe('slots', () => {
  it('stores at most 4 selections, or fewer when a smaller cap is given (2 in the Simplified look)', () => {
    let s = addSlot([], { start: 0, end: 5 });
    s = addSlot(s, { start: 5, end: 9 });
    s = addSlot(s, { start: 9, end: 12 });
    s = addSlot(s, { start: 12, end: 14 });
    expect(s.map((x) => x.name)).toEqual(['Slot 1', 'Slot 2', 'Slot 3', 'Slot 4']);
    expect(() => addSlot(s, { start: 1, end: 2 })).toThrow(/All 4 slots/);
    expect(() => addSlot(s.slice(0, 2), { start: 1, end: 2 }, undefined, 2)).toThrow(/All 2 slots/);
  });
  it('reuses the lowest free name after a delete, and can rename and update', () => {
    let s = addSlot(addSlot([], { start: 0, end: 5 }), { start: 5, end: 9 });
    s = removeSlot(s, s[0].id);
    s = addSlot(s, { start: 1, end: 3 });
    expect(s.map((x) => x.name).sort()).toEqual(['Slot 1', 'Slot 2']);
    s = renameSlot(s, s[0].id, '  Chorus ');
    expect(s[0].name).toBe('Chorus');
    s = updateSlot(s, s[0].id, { start: 2, end: 4 });
    expect(s[0]).toMatchObject({ start: 2, end: 4 });
  });
  it('clamps regions to the file and to the 60 s limit', () => {
    expect(clampRegion({ start: -3, end: 500 }, 100)).toEqual({ start: 0, end: 60 });
    expect(clampRegion({ start: 40, end: 120 }, 100, 'start')).toEqual({ start: 40, end: 100 });
    const tiny = clampRegion({ start: 10, end: 10.01 }, 100);
    expect(tiny.end - tiny.start).toBeCloseTo(0.25, 5);
    expect(clampRegion({ start: 9, end: 4 }, 100)).toEqual({ start: 4, end: 9 });
  });
  it('formats times', () => { expect(fmtTime(74)).toBe('1:14.0'); expect(fmtTime(6, 0)).toBe('0:06'); });
  it('never prints 60 seconds, and survives bad numbers', () => {
    expect(fmtTime(59.96)).toBe('1:00.0');
    expect(fmtTime(59.6, 0)).toBe('1:00');
    expect(fmtTime(119.99, 1)).toBe('2:00.0');
    expect(fmtTime(NaN)).toBe('0:00.0');
    expect(fmtTime(-1, 0)).toBe('0:00');
  });
  it('moves a region without shrinking it at the edges of the file', () => {
    expect(shiftRegion({ start: 0, end: 5 }, -0.1, 100)).toEqual({ start: 0, end: 5 });
    expect(shiftRegion({ start: 95, end: 100 }, 1, 100)).toEqual({ start: 95, end: 100 });
    const r = shiftRegion({ start: 10, end: 15 }, 0.5, 100);
    expect(r.start).toBeCloseTo(10.5, 9); expect(r.end).toBeCloseTo(15.5, 9);
  });
  it('loads only well-formed stored slots and repairs missing names', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    store.k = JSON.stringify([{ id: 'a', start: 1, end: 4 }, { id: 'b', name: 'Hook', start: 5, end: 2 }, { id: 'c', name: 'Neg', start: -1, end: 3 }, { id: 'd', name: 'Ok', start: 0, end: 2 }, null]);
    expect(loadSlots('k')).toEqual([{ id: 'a', name: 'Slot 1', start: 1, end: 4 }, { id: 'd', name: 'Ok', start: 0, end: 2 }]);
    store.k = JSON.stringify([{ id: 'x', name: 'A', start: 1, end: 4 }, { id: 'y', name: 'B', start: 5, end: 9 }]); // letters read as notes
    expect(loadSlots('k').map((x) => x.name)).toEqual(['Slot 1', 'Slot 2']);
    expect(loadSlots('missing')).toEqual([]);
    delete (globalThis as any).localStorage;
    expect(loadSlots('k')).toEqual([]);
  });
});

describe('file validation', () => {
  it('accepts the four formats and rejects others and big files', () => {
    for (const n of ['a.wav', 'a.MP3', 'a.flac', 'a.ogg']) expect(validateFile({ name: n, size: 1000 })).toBeNull();
    expect(validateFile({ name: 'a.m4a', size: 1000 })).toMatch(/Unsupported/);
    expect(validateFile({ name: 'a.wav', size: 26 * 1024 * 1024 })).toMatch(/25 MB/);
    expect(validateFile({ name: 'a.wav', size: 0 })).toMatch(/empty/);
  });
});

describe('header sniffing', () => {
  it('reads a WAV header', () => {
    const b = new Uint8Array(64);
    const w = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
    const dv = new DataView(b.buffer);
    w(0, 'RIFF'); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 2, true); dv.setUint32(24, 48000, true); dv.setUint32(28, 192000, true);
    w(36, 'data'); dv.setUint32(40, 192000 * 3, true);
    expect(sniffHeader(b)).toEqual({ format: 'wav', sampleRate: 48000, channels: 2, durationSeconds: 3 });
  });
  it('finds the first MP3 frame after a large ID3 tag (cover art)', () => {
    const tag = 300 * 1024;
    const b = new Uint8Array(tag + 10 + 64);
    b.set([0x49, 0x44, 0x33, 3, 0, 0, (tag >> 21) & 0x7f, (tag >> 14) & 0x7f, (tag >> 7) & 0x7f, tag & 0x7f]);
    b.set([0xff, 0xfb, 0x90, 0x00], 10 + tag); // MPEG1 Layer III, 44.1 kHz, stereo
    expect(sniffHeader(b)).toMatchObject({ format: 'mp3', sampleRate: 44100, channels: 2 });
  });
  it('returns unknown for junk', () => {
    expect(sniffHeader(new Uint8Array(32)).format).toBe('unknown');
  });
});
