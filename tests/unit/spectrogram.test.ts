import { describe, expect, it } from 'vitest';
import { bandBins, computeSpectrogram, spectrogramPixels } from '../../src/mcore/core/spectrogram';

const SR = 44100;
const tone = (f: number, secs: number) => Float32Array.from({ length: Math.round(secs * SR) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * f * i) / SR));
const argmax = (a: ArrayLike<number>) => Array.from(a).indexOf(Math.max(...Array.from(a)));

describe('spectrogram', () => {
  it('log bands are ordered, non-empty and inside the spectrum', () => {
    const b = bandBins(64, 2048, SR, 40, 16000);
    expect(b.length).toBe(64);
    for (let i = 0; i < b.length; i++) { expect(b[i][1]).toBeGreaterThan(b[i][0]); expect(b[i][1]).toBeLessThanOrEqual(1024); if (i) expect(b[i][0]).toBeGreaterThanOrEqual(b[i - 1][0]); }
  });
  it('puts a 1 kHz tone in the band that holds 1 kHz, in every column', async () => {
    const s = (await computeSpectrogram(tone(1000, 3), SR, { maxCols: 80 }))!;
    const expected = Math.round((64 * Math.log(1000 / 40)) / Math.log(16000 / 40) - 0.5);
    for (const c of [3, 20, 40, s.cols - 2]) expect(Math.abs(argmax(s.data.subarray(c * s.bands, (c + 1) * s.bands)) - expected)).toBeLessThanOrEqual(2);
  });
  it('a higher tone lands in a higher band', async () => {
    const lo = (await computeSpectrogram(tone(300, 2), SR, { maxCols: 40 }))!, hi = (await computeSpectrogram(tone(5000, 2), SR, { maxCols: 40 }))!;
    expect(argmax(hi.data.subarray(10 * 64, 11 * 64))).toBeGreaterThan(argmax(lo.data.subarray(10 * 64, 11 * 64)) + 15);
  });
  it('silence is dark, the column count is capped, and it can be cancelled', async () => {
    const sil = (await computeSpectrogram(new Float32Array(SR * 2), SR, { maxCols: 50 }))!;
    expect(Math.max(...sil.data)).toBe(0);
    expect((await computeSpectrogram(tone(440, 20), SR, { maxCols: 100 }))!.cols).toBeLessThanOrEqual(100);
    expect(await computeSpectrogram(tone(440, 5), SR, {}, () => {}, () => true)).toBeNull();
  });
  it('pixels: lowest frequency at the bottom, silence transparent, loud opaque', () => {
    const s = { cols: 1, bands: 2, hopSeconds: 0.1, data: Uint8ClampedArray.from([255, 0]) };
    const px = spectrogramPixels(s);
    expect(px[3]).toBe(0); // top row = band 1 (value 0): transparent
    expect(px[7]).toBe(255); // bottom row = band 0 (value 255): opaque
  });
});
