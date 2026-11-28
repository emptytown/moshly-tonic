/** Reads sample rate / channels / duration from a file header, without decoding. Pure and unit-tested. */
export interface HeaderInfo {
  format: 'wav' | 'flac' | 'ogg' | 'mp3' | 'unknown';
  sampleRate: number | null;
  channels: number | null;
  durationSeconds: number | null;
  /** True when the duration is an estimate (size over the first frame's bitrate), not a frame count: only fit to refuse files far over a limit. */
  durationApproximate?: boolean;
}

const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const tag = (b: Uint8Array, o: number, s: string) => s.split('').every((c, i) => b[o + i] === c.charCodeAt(0));

/** Truncated or corrupt headers can yield nonsense (undefined bytes, zero or absurd rates): anything implausible becomes null. */
export function sniffHeader(b: Uint8Array, totalBytes?: number): HeaderInfo {
  const h = sniffRaw(b, totalBytes);
  const inRange = (x: number | null | undefined, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
  return {
    format: h.format,
    sampleRate: inRange(h.sampleRate, 1000, 768000),
    channels: inRange(h.channels, 1, 32),
    durationSeconds: inRange(h.durationSeconds, Number.MIN_VALUE, 1e7),
    ...(h.durationApproximate ? { durationApproximate: true } : {}),
  };
}

function sniffRaw(b: Uint8Array, totalBytes?: number): HeaderInfo {
  const none: HeaderInfo = { format: 'unknown', sampleRate: null, channels: null, durationSeconds: null };
  if (b.length < 12) return none;

  if (tag(b, 0, 'RIFF') && tag(b, 8, 'WAVE')) {
    let o = 12, ch: number | null = null, sr: number | null = null, byteRate = 0;
    while (o + 8 <= b.length) {
      const size = u32(b, o + 4);
      if (tag(b, o, 'fmt ') && o + 24 <= b.length) { ch = u16(b, o + 10); sr = u32(b, o + 12); byteRate = u32(b, o + 16); }
      if (tag(b, o, 'data')) return { format: 'wav', sampleRate: sr, channels: ch, durationSeconds: byteRate > 0 && size < 0xffffffff ? size / byteRate : null };
      o += 8 + size + (size & 1);
    }
    return { format: 'wav', sampleRate: sr, channels: ch, durationSeconds: null };
  }

  if (tag(b, 0, 'fLaC') && b.length >= 26) {
    const sr = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4);
    const channels = ((b[20] >> 1) & 7) + 1;
    const total = (b[21] & 15) * 2 ** 32 + u32(new Uint8Array([b[25], b[24], b[23], b[22]]), 0);
    return { format: 'flac', sampleRate: sr, channels, durationSeconds: sr > 0 && total > 0 ? total / sr : null };
  }

  if (tag(b, 0, 'OggS')) {
    const p = 27 + b[26];
    if (tag(b, p + 1, 'vorbis')) return { format: 'ogg', channels: b[p + 11], sampleRate: u32(b, p + 12), durationSeconds: null };
    if (tag(b, p, 'OpusHead')) return { format: 'ogg', channels: b[p + 9], sampleRate: u32(b, p + 12), durationSeconds: null };
    return { ...none, format: 'ogg' };
  }

  let o = 0;
  if (tag(b, 0, 'ID3') && b.length > 10) o = 10 + (((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f));
  for (let i = o; i + 4 <= Math.min(b.length, o + 4096); i++) {
    if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) {
      const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, sri = (b[i + 2] >> 2) & 3;
      if (ver === 1 || layer === 0 || sri === 3) continue;
      const base = [44100, 48000, 32000][sri];
      const sr = ver === 3 ? base : ver === 2 ? base / 2 : base / 4;
      const mono = ((b[i + 3] >> 6) & 3) === 3;
      const d = mp3Duration(b, i, ver, layer, sr, mono, totalBytes === undefined ? undefined : Math.max(0, totalBytes - o)); // the ID3 tag (and its cover art) is not audio
      return { format: 'mp3', sampleRate: sr, channels: mono ? 1 : 2, durationSeconds: d?.seconds ?? null, ...(d?.approximate ? { durationApproximate: true } : {}) };
    }
  }
  return none;
}

const MP3_KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** Layer III only. The Xing/Info frame count when there is one, else the file size over the first frame's bitrate (exact for constant bitrate, an estimate otherwise). Lets a very long MP3 be refused before it is decoded to hundreds of MB of PCM. */
function mp3Duration(b: Uint8Array, i: number, ver: number, layer: number, sr: number, mono: boolean, totalBytes?: number): { seconds: number; approximate: boolean } | null {
  if (layer !== 1 || sr <= 0) return null;
  const perFrame = ver === 3 ? 1152 : 576;
  const x = i + 4 + (ver === 3 ? (mono ? 17 : 32) : mono ? 9 : 17);
  if ((tag(b, x, 'Xing') || tag(b, x, 'Info')) && x + 12 <= b.length && (b[x + 7] & 1)) {
    const frames = ((b[x + 8] << 24) | (b[x + 9] << 16) | (b[x + 10] << 8) | b[x + 11]) >>> 0;
    if (frames > 0) return { seconds: (frames * perFrame) / sr, approximate: false };
  }
  const kbps = (ver === 3 ? MP3_KBPS_V1 : MP3_KBPS_V2)[b[i + 2] >> 4];
  return kbps && totalBytes ? { seconds: (totalBytes * 8) / (kbps * 1000), approximate: true } : null; // exact for constant bitrate only; a variable-bitrate file without a Xing frame can be several times off
}

/** Ogg only: the duration from the granule position of the last page (Opus counts at 48 kHz, Vorbis at its own rate). `head` is the start of the file, `tail` its last bytes. Null when it cannot be read. */
export function oggDuration(head: Uint8Array, tail: Uint8Array): number | null {
  if (!tag(head, 0, 'OggS')) return null;
  const p = 27 + head[26];
  const opus = tag(head, p, 'OpusHead');
  const sr = opus ? 48000 : tag(head, p + 1, 'vorbis') ? u32(head, p + 12) : 0;
  if (!(sr > 0)) return null;
  for (let i = tail.length - 14; i >= 0; i--) {
    if (tag(tail, i, 'OggS')) {
      const lo = u32(tail, i + 6), hi = u32(tail, i + 10);
      if (hi === 0xffffffff && lo === 0xffffffff) return null; // -1: no packet finishes on this page
      const g = hi * 2 ** 32 + lo, pre = opus ? u16(head, p + 10) : 0;
      return g > pre ? (g - pre) / sr : null;
    }
  }
  return null;
}
