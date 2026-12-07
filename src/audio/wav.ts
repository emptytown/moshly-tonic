/**
 * WAV read by Tonic itself, so a WAV never depends on the browser's decoder (Safari's decodeAudioData refuses some valid files,
 * e.g. 24-bit PCM on some iOS versions). Handles RIFF WAVE with PCM 8 (unsigned), 16, 24 and 32-bit integers, 32 and 64-bit
 * float, WAVE_FORMAT_EXTENSIBLE, chunks in any order with odd-size padding, and a data size that is wrong or 0xFFFFFFFF
 * (streaming writers): the data then runs to the end of the file. Anything else (compressed WAV, RF64) returns null and the
 * browser's decoder is tried.
 */
export interface WavAudio { sampleRate: number; channels: Float32Array<ArrayBuffer>[] }

const tag = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

export function parseWav(buf: ArrayBuffer): WavAudio | null {
  const v = new DataView(buf);
  if (v.byteLength < 44 || tag(v, 0) !== 'RIFF' || tag(v, 8) !== 'WAVE') return null;
  let fmt: { format: number; channels: number; sampleRate: number; blockAlign: number; bits: number } | null = null;
  let dataAt = -1, dataSize = 0;
  for (let o = 12; o + 8 <= v.byteLength;) {
    const id = tag(v, o), size = v.getUint32(o + 4, true), body = o + 8;
    if (id === 'fmt ' && size >= 16 && body + 16 <= v.byteLength) {
      let format = v.getUint16(body, true);
      if (format === 0xfffe && size >= 40 && body + 26 <= v.byteLength) format = v.getUint16(body + 24, true); // sub-format GUID starts with the tag
      fmt = { format, channels: v.getUint16(body + 2, true), sampleRate: v.getUint32(body + 4, true), blockAlign: v.getUint16(body + 12, true), bits: v.getUint16(body + 14, true) };
    } else if (id === 'data') {
      dataAt = body; dataSize = Math.min(size, v.byteLength - body);
      if (fmt) break; // fmt usually comes first; when it does not, keep looking for it
      if (size === 0xffffffff || body + size > v.byteLength) break;
    }
    if (size === 0xffffffff) break;
    o = body + size + (size & 1);
  }
  if (!fmt || dataAt < 0) return null;
  const { format, channels: ch, sampleRate, bits } = fmt;
  const bytes = bits / 8, block = fmt.blockAlign || ch * bytes;
  const okInt = format === 1 && [8, 16, 24, 32].includes(bits), okFloat = format === 3 && (bits === 32 || bits === 64);
  if (!(okInt || okFloat) || ch < 1 || ch > 32 || !(sampleRate >= 1000) || block < ch * bytes) return null;
  const frames = Math.floor(dataSize / block);
  const out = Array.from({ length: ch }, () => new Float32Array(frames));
  for (let c = 0; c < ch; c++) {
    const dst = out[c];
    let p = dataAt + c * bytes;
    for (let i = 0; i < frames; i++, p += block) {
      dst[i] = okFloat ? (bits === 32 ? v.getFloat32(p, true) : v.getFloat64(p, true))
        : bits === 16 ? v.getInt16(p, true) / 32768
        : bits === 24 ? (((v.getUint8(p + 2) << 24) | (v.getUint8(p + 1) << 16) | (v.getUint8(p) << 8)) >> 8) / 8388608
        : bits === 32 ? v.getInt32(p, true) / 2147483648
        : (v.getUint8(p) - 128) / 128;
    }
  }
  return { sampleRate, channels: out };
}
