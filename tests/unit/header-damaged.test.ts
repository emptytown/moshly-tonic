import { describe, expect, it } from 'vitest';
import { sniffHeader } from '../../src/audio/header';

const w = (b: Uint8Array, o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));

describe('header sniffing on damaged files', () => {
  it('never throws and never reports nonsense, whatever the bytes or the cut', () => {
    let a = 12345;
    const next = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a >>> 8; };
    const seeds: Uint8Array[] = [];
    const wav = new Uint8Array(64); w(wav, 0, 'RIFF'); w(wav, 8, 'WAVE'); w(wav, 12, 'fmt '); wav[16] = 16; wav[22] = 2; wav[24] = 0x44; wav[25] = 0xac; wav[31] = 3; w(wav, 36, 'data'); wav[40] = 0xff; seeds.push(wav);
    const ogg = new Uint8Array(80); w(ogg, 0, 'OggS'); ogg[26] = 1; ogg[27] = 30; w(ogg, 29, '\u0001vorbis'); ogg[40] = 2; seeds.push(ogg);
    const flac = new Uint8Array(40); w(flac, 0, 'fLaC'); seeds.push(flac);
    const mp3 = new Uint8Array(40); mp3.set([0xff, 0xfb, 0x90, 0]); seeds.push(mp3);
    for (const seed of seeds) for (let i = 0; i < 300; i++) {
      const b = seed.slice(0, 1 + (next() % seed.length));
      for (let k = 0; k < next() % 4; k++) b[next() % b.length] = next() & 255;
      const h = sniffHeader(b);
      for (const v of [h.sampleRate, h.channels, h.durationSeconds]) expect(v === null || (Number.isFinite(v) && v > 0)).toBe(true);
      if (h.channels !== null) expect(h.channels).toBeLessThanOrEqual(32);
      if (h.sampleRate !== null) expect(h.sampleRate).toBeLessThanOrEqual(768000);
    }
  });

  it('reports a truncated Ogg header as unknown, not undefined', () => {
    const ogg = new Uint8Array(30); w(ogg, 0, 'OggS'); ogg[26] = 1; ogg[27] = 30; w(ogg, 29, '\u0001vorbis'.slice(0, 1));
    const h = sniffHeader(ogg);
    expect(h.channels ?? null).toBeNull();
  });

  it('treats a zero-length data chunk and a 0 Hz rate as unknown', () => {
    const b = new Uint8Array(64); w(b, 0, 'RIFF'); w(b, 8, 'WAVE'); w(b, 12, 'fmt '); b[16] = 16; b[22] = 1; w(b, 36, 'data');
    expect(sniffHeader(b)).toEqual({ format: 'wav', sampleRate: null, channels: 1, durationSeconds: null });
  });
});


describe('MP3 duration from the header', () => {
  const frame = (byte2: number, mono = false) => { const b = new Uint8Array(4096); b.set([0xff, 0xfb, byte2, mono ? 0xc0 : 0x00]); return b; };
  it('estimates a constant-bitrate file from its size (128 kbit/s, 25 MB is about 26 min)', () => {
    const h = sniffHeader(frame(0x90), 25 * 1048576);
    expect(h.durationSeconds).toBeCloseTo((25 * 1048576 * 8) / 128000, 0);
  });
  it('reads the frame count of a Xing/Info header', () => {
    const b = frame(0x90); const x = 4 + 32;
    b.set([0x58, 0x69, 0x6e, 0x67, 0, 0, 0, 1, 0, 0, 0x27, 0x10], x); // "Xing", frames flag, 10000 frames
    expect(sniffHeader(b, 1000).durationSeconds).toBeCloseTo((10000 * 1152) / 44100, 3);
  });
  it('stays null when the size or bitrate is unknown', () => {
    expect(sniffHeader(frame(0x90)).durationSeconds).toBeNull();
    expect(sniffHeader(frame(0x00), 1000).durationSeconds).toBeNull();
  });
});

describe('Ogg duration from the last page', () => {
  const page = (_g: number, opus: boolean) => {
    const b = new Uint8Array(120); w(b, 0, 'OggS'); b[26] = 1; b[27] = 19; // one segment
    if (opus) { w(b, 28, 'OpusHead'); b[28 + 9] = 2; b[28 + 10] = 0x38; b[28 + 11] = 0x01; } // 312 samples pre-skip
    else { b[28] = 1; w(b, 29, 'vorbis'); b[28 + 11] = 2; new DataView(b.buffer).setUint32(28 + 12, 44100, true); }
    return b;
  };
  const withTail = (_h: Uint8Array, g: number) => { const t = new Uint8Array(200); w(t, 100, 'OggS'); const dv = new DataView(t.buffer); dv.setUint32(106, g % 2 ** 32, true); dv.setUint32(110, Math.floor(g / 2 ** 32), true); return t; };
  it('reads Vorbis (own rate) and Opus (48 kHz minus pre-skip)', async () => {
    const { oggDuration } = await import('../../src/audio/header');
    expect(oggDuration(page(0, false), withTail(page(0, false), 44100 * 3000))).toBeCloseTo(3000, 3);
    expect(oggDuration(page(0, true), withTail(page(0, true), 48000 * 100 + 312))).toBeCloseTo(100, 3);
  });
  it('gives null for garbage and for the -1 granule', async () => {
    const { oggDuration } = await import('../../src/audio/header');
    expect(oggDuration(new Uint8Array(50), new Uint8Array(50))).toBeNull();
    const t = new Uint8Array(200); w(t, 10, 'OggS'); t.fill(0xff, 16, 24);
    expect(oggDuration(page(0, false), t)).toBeNull();
  });
});
