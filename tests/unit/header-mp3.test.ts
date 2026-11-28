import { describe, expect, it } from 'vitest';
import { sniffHeader } from '../../src/audio/header';

/** An MP3 prefix: an ID3v2 tag of `tagBytes` (cover art), then one MPEG-1 Layer III frame header at 128 kbit/s, 44.1 kHz. */
function mp3Prefix(tagBytes: number, frame = [0xff, 0xfb, 0x90, 0x00]) {
  const b = new Uint8Array(10 + 64);
  b.set([0x49, 0x44, 0x33, 3, 0, 0, (tagBytes >> 21) & 0x7f, (tagBytes >> 14) & 0x7f, (tagBytes >> 7) & 0x7f, tagBytes & 0x7f]);
  // the prefix we pass is short, so the frame sits right after the 10-byte header for the sniffer to find: the sniffer starts at the tag end
  // (10 + tagBytes), so we hand it a buffer that already begins after a tag of that size
  const big = new Uint8Array(10 + tagBytes + 64); big.set(b.subarray(0, 10)); big.set(frame, 10 + tagBytes);
  return big;
}

describe('MP3 duration estimate', () => {
  it('does not count the ID3 tag (cover art) as audio', () => {
    const total = 8_000_000, tag = 1_900_000;
    const h = sniffHeader(mp3Prefix(tag), total);
    expect(h.durationSeconds).toBeCloseTo(((total - 10 - tag) * 8) / 128000, 0); // about 380 s; counting the tag gave 500 s
    expect(h.durationSeconds!).toBeLessThan(600);
  });
  it('says when the figure is only an estimate from the first frame\'s bitrate', () => {
    expect(sniffHeader(mp3Prefix(0), 4_000_000).durationApproximate).toBe(true);
  });
  it('a Xing frame count is exact', () => {
    const b = mp3Prefix(0); const x = 10 + 4 + 32;
    b.set([0x58, 0x69, 0x6e, 0x67, 0, 0, 0, 1, 0, 0, 0x27, 0x10], x);
    const h = sniffHeader(b, 4_000_000);
    expect(h.durationApproximate).toBeUndefined();
    expect(h.durationSeconds).toBeCloseTo((10000 * 1152) / 44100, 3);
  });
});
