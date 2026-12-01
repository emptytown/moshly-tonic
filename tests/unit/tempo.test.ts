import { describe, expect, it } from 'vitest';
import { estimateTempo } from '../../src/mcore/core/tempo';

const SR = 44100;
const clicks = (bpm: number, seconds: number, jitterMs = 0) => {
  const x = new Float32Array(SR * seconds); let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let t = 0; t < x.length; t += (60 / bpm) * SR) { const s = Math.round(t + rnd() * jitterMs * 2 * SR / 1000); for (let i = 0; i < 400 && s + i < x.length; i++) if (s + i >= 0) x[s + i] += 0.6 * Math.sin((2 * Math.PI * 1000 * i) / SR) * Math.exp(-i / 80); }
  return x;
};

describe('own tempo estimator', () => {
  it.each([75, 90, 100, 128, 140])('%i BPM click track within 0.5 %', (bpm) => {
    const r = estimateTempo(clicks(bpm, 20), SR);
    expect(Math.abs(r.bpm! - bpm) / bpm).toBeLessThan(0.005);
    expect(r.confidence).toBeGreaterThan(0.5);
    expect(r.alternatives).toEqual([Math.round(r.bpm! * 5) / 10, Math.round(r.bpm! * 20) / 10].filter((x) => x >= 30 && x <= 300));
  });
  it('survives 10 ms of timing jitter (a human drummer)', () => {
    expect(Math.abs(estimateTempo(clicks(112, 20, 10), SR).bpm! - 112)).toBeLessThan(1.5);
  });
  it('says nothing for silence and for too little audio', () => {
    expect(estimateTempo(new Float32Array(SR * 10), SR).bpm).toBeNull();
    expect(estimateTempo(new Float32Array(SR / 4), SR).bpm).toBeNull();
  });
});
