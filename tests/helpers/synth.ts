import type { AnalysisInput } from '../../src/analysis/types';

export const SR = 44100;

export function sine(freq: number, seconds: number, amp = 0.5): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR);
  return out;
}

/** Sum of tones with a few decaying harmonics, so it looks like an instrument and not a test tone. */
export function chord(freqs: number[], seconds: number, amp = 0.2): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  for (const f of freqs) for (let h = 1; h <= 4; h++) {
    const a = amp / h;
    for (let i = 0; i < n; i++) out[i] += a * Math.sin((2 * Math.PI * f * h * i) / SR);
  }
  return out;
}

/** Deterministic noise bursts every `period` seconds: a click train. */
export function clicks(bpm: number, seconds: number): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  const period = Math.round((60 / bpm) * SR);
  for (let s = 0; s < n; s += period) {
    for (let j = 0; j < 200 && s + j < n; j++) {
      out[s + j] = ((((s + j) * 2654435761) >>> 0) / 4294967296 * 2 - 1) * Math.exp(-j / 30);
    }
  }
  return out;
}

export const asInput = (data: Float32Array, over: Partial<AnalysisInput> = {}): AnalysisInput => ({
  left: data,
  right: data,
  sampleRate: SR,
  fileName: 'synthetic.wav',
  fileDurationSeconds: data.length / SR,
  fileSampleRate: SR,
  fileChannels: 1,
  regionStart: 0,
  ...over,
});
