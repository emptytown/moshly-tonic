import { describe, expect, it } from 'vitest';
import { parseWav } from '../../src/audio/wav';

/** A WAV file: fmt (optionally extensible), an optional LIST chunk, data. */
function wav(o: { format: number; bits: number; ch: number; sr: number; samples: number[]; extensible?: boolean; list?: boolean; dataSize?: number }) {
  const bytes = o.bits / 8, data = new Uint8Array(o.samples.length * bytes), dv = new DataView(data.buffer);
  o.samples.forEach((s, i) => {
    const p = i * bytes;
    if (o.format === 3) o.bits === 32 ? dv.setFloat32(p, s, true) : dv.setFloat64(p, s, true);
    else if (o.bits === 8) dv.setUint8(p, Math.round(s * 127) + 128);
    else if (o.bits === 16) dv.setInt16(p, Math.round(s * 32767), true);
    else if (o.bits === 24) { const v = Math.round(s * 8388607); dv.setUint8(p, v & 255); dv.setUint8(p + 1, (v >> 8) & 255); dv.setUint8(p + 2, (v >> 16) & 255); }
    else dv.setInt32(p, Math.round(s * 2147483647), true);
  });
  const fmtSize = o.extensible ? 40 : 16, list = o.list ? 8 + 5 + 1 : 0, total = 12 + 8 + fmtSize + list + 8 + data.length;
  const b = new Uint8Array(total), v = new DataView(b.buffer); let p = 0;
  const s4 = (t: string) => { for (const c of t) b[p++] = c.charCodeAt(0); };
  s4('RIFF'); v.setUint32(p, total - 8, true); p += 4; s4('WAVE');
  s4('fmt '); v.setUint32(p, fmtSize, true); p += 4;
  v.setUint16(p, o.extensible ? 0xfffe : o.format, true); v.setUint16(p + 2, o.ch, true); v.setUint32(p + 4, o.sr, true);
  v.setUint32(p + 8, o.sr * o.ch * bytes, true); v.setUint16(p + 12, o.ch * bytes, true); v.setUint16(p + 14, o.bits, true);
  if (o.extensible) { v.setUint16(p + 16, 22, true); v.setUint16(p + 18, o.bits, true); v.setUint16(p + 24, o.format, true); }
  p += fmtSize;
  if (o.list) { s4('LIST'); v.setUint32(p, 5, true); p += 4; s4('INFO'); b[p++] = 0; b[p++] = 0; } // odd size, padded
  s4('data'); v.setUint32(p, o.dataSize ?? data.length, true); p += 4; b.set(data, p);
  return b.buffer;
}

const s = [0, 0.5, -0.5, 0.25, -1, 0.999];
describe('parseWav (Tonic reads WAV itself, whatever the browser)', () => {
  for (const [format, bits, tol] of [[1, 8, 0.01], [1, 16, 1e-4], [1, 24, 1e-6], [1, 32, 1e-8], [3, 32, 1e-7], [3, 64, 0]] as const) {
    it(`${format === 3 ? 'float' : 'PCM'} ${bits}-bit stereo`, () => {
      const w = parseWav(wav({ format, bits, ch: 2, sr: 44100, samples: s }))!;
      expect(w.sampleRate).toBe(44100);
      expect(w.channels.length).toBe(2);
      expect(w.channels[0].length).toBe(3);
      [0, 2, 4].forEach((k, i) => expect(Math.abs(w.channels[0][i] - s[k])).toBeLessThanOrEqual(tol + 1e-7));
      [1, 3, 5].forEach((k, i) => expect(Math.abs(w.channels[1][i] - s[k])).toBeLessThanOrEqual(tol + 1e-7));
    });
  }
  it('24-bit extensible with a padded LIST chunk before data', () => {
    const w = parseWav(wav({ format: 1, bits: 24, ch: 2, sr: 48000, samples: s, extensible: true, list: true }))!;
    expect(w.sampleRate).toBe(48000);
    expect(w.channels[1][1]).toBeCloseTo(0.25, 5);
  });
  it('a data size of 0xFFFFFFFF (streaming writer) runs to the end of the file', () => {
    const w = parseWav(wav({ format: 1, bits: 16, ch: 1, sr: 22050, samples: s, dataSize: 0xffffffff }))!;
    expect(w.channels[0].length).toBe(6);
  });
  it('leaves compressed WAV and non-WAV to the browser', () => {
    expect(parseWav(wav({ format: 2, bits: 16, ch: 1, sr: 22050, samples: s }))).toBeNull();
    expect(parseWav(new ArrayBuffer(100))).toBeNull();
  });
});
