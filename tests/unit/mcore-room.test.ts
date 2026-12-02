import { describe, expect, it } from 'vitest';
import { airAbsorption, criticalDistance, delayForDistance, eyring, roomModes, sabine, schroederFrequency, speedOfSound } from '../../src/mcore/core/room/physics';
import { roomParameters, roomParametersByOctave } from '../../src/mcore/core/room/decay';

/** Exponentially decaying noise with reverberation time T, plus a noise floor `noiseDb` below the start. */
function syntheticIr(T: number, sr: number, seconds: number, noiseDb: number, seed = 1) {
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const ir = new Float64Array(Math.round(seconds * sr)), k = (3 * Math.LN10) / T, nf = 10 ** (noiseDb / 20);
  for (let i = 0; i < ir.length; i++) ir[i] = rnd() * Math.exp((-k * i) / sr) + nf * rnd();
  ir[0] = 1;
  return ir;
}

describe('room physics', () => {
  it('speed of sound and delay follow temperature', () => {
    expect(speedOfSound(20)).toBeCloseTo(343.2, 0);
    expect(delayForDistance(30, 10) - delayForDistance(30, 25)).toBeCloseTo(2.27, 1);
  });
  it('axial modes of a 5 m room start at c / 2L', () => {
    const m = roomModes(5, 4, 3, 100);
    expect(m[0].hz).toBeCloseTo(speedOfSound() / 10, 3);
    expect(m[0].kind).toBe('axial');
    expect(m.every((x, i) => i === 0 || x.hz >= m[i - 1].hz)).toBe(true);
  });
  it('Schroeder frequency and critical distance', () => {
    expect(schroederFrequency(0.5, 125)).toBeCloseTo(126.5, 0);
    expect(criticalDistance(1000, 1.5)).toBeCloseTo(1.47, 1);
  });
  it('air absorption matches ISO 9613-1 tables (20 °C, 50 % RH)', () => {
    expect(airAbsorption(1000).dbPerMetre).toBeCloseTo(0.00466, 3);
    expect(airAbsorption(4000).dbPerMetre).toBeGreaterThan(0.02);
    expect(airAbsorption(4000).dbPerMetre).toBeLessThan(0.035);
  });
  it('Sabine and Eyring agree for low absorption and differ for high', () => {
    const V = 200, S = 220;
    expect(sabine(V, S * 0.05) / eyring(V, S, 0.05)).toBeCloseTo(1.025, 1);
    expect(sabine(V, S * 0.5)).toBeGreaterThan(eyring(V, S, 0.5) * 1.3);
  });
});

describe('ISO 3382 from an impulse response', () => {
  const sr = 16000;
  it('recovers T20, T30 and EDT of an exponential decay despite a noise floor', () => {
    const p = roomParameters(syntheticIr(1.2, sr, 3, -70), sr);
    expect(p.t20!).toBeCloseTo(1.2, 1);
    expect(p.t30!).toBeCloseTo(1.2, 1);
    expect(p.edt!).toBeGreaterThan(1.0);
    expect(p.edt!).toBeLessThan(1.4);
    expect(p.rangeDb).toBeGreaterThan(55);
  });
  it('clarity and definition follow the decay rate', () => {
    const dry = roomParameters(syntheticIr(0.4, sr, 2, -70), sr), wet = roomParameters(syntheticIr(2, sr, 4, -70), sr);
    expect(dry.c80).toBeGreaterThan(wet.c80 + 5);
    expect(dry.d50).toBeGreaterThan(wet.d50);
    expect(dry.ts).toBeLessThan(wet.ts);
    // theory for an ideal decay: C80 = 10 lg(exp(13.82 * 0.08 / T) - 1)
    expect(wet.c80).toBeCloseTo(10 * Math.log10(Math.exp((13.82 * 0.08) / 2) - 1), 0);
  });
  it('refuses T30 when the noise leaves too little range', () => {
    const p = roomParameters(syntheticIr(1, sr, 3, -35), sr);
    expect(p.t30).toBeNull();
  });
  it('per octave', () => {
    const r = roomParametersByOctave(syntheticIr(1, sr, 3, -80), sr);
    expect(r.bands.map((b) => b.hz)).toEqual([125, 250, 500, 1000, 2000, 4000]);
    expect(r.mid.t20!).toBeCloseTo(1, 0);
  });
});
