/**
 * Room and propagation physics from first principles (SI units throughout). Each function states its model; nothing here is
 * fitted to data. Sources: Kuttruff, Room Acoustics (6th ed.); ISO 9613-1:1993 (air absorption); ISO 3382-1/2.
 */

/** Speed of sound in dry air, m/s: c = 331.3 sqrt(1 + T/273.15). 343.2 m/s at 20 °C. */
export const speedOfSound = (temperatureC = 20) => 331.3 * Math.sqrt(1 + temperatureC / 273.15);

/**
 * Time for sound to travel `metres`, ms. Use it to set a delay from a measured distance; the temperature matters on long throws:
 * over 30 m the delay differs by 2.3 ms between 10 °C and 25 °C (more than a quarter period at 100 Hz).
 */
export const delayForDistance = (metres: number, temperatureC = 20) => (1000 * metres) / speedOfSound(temperatureC);

/** Distance sound travels in `ms`, m (the inverse of delayForDistance). */
export const distanceForDelay = (ms: number, temperatureC = 20) => (ms / 1000) * speedOfSound(temperatureC);

export type ModeKind = 'axial' | 'tangential' | 'oblique';
export interface RoomMode { hz: number; n: [number, number, number]; kind: ModeKind }

/**
 * Natural frequencies of a rectangular room with rigid walls, f = (c/2) sqrt((nx/Lx)^2 + (ny/Ly)^2 + (nz/Lz)^2), sorted, up to
 * `maxHz`. Axial modes (one index non-zero) are the strongest, tangential about 3 dB and oblique about 6 dB weaker.
 */
export function roomModes(lx: number, ly: number, lz: number, maxHz = 200, temperatureC = 20): RoomMode[] {
  const c = speedOfSound(temperatureC), out: RoomMode[] = [];
  const max = (l: number) => Math.floor((2 * maxHz * l) / c);
  for (let a = 0; a <= max(lx); a++) for (let b = 0; b <= max(ly); b++) for (let d = 0; d <= max(lz); d++) {
    const nz = +(a > 0) + +(b > 0) + +(d > 0); if (!nz) continue;
    const hz = (c / 2) * Math.hypot(a / lx, b / ly, d / lz);
    if (hz <= maxHz) out.push({ hz, n: [a, b, d], kind: nz === 1 ? 'axial' : nz === 2 ? 'tangential' : 'oblique' });
  }
  return out.sort((p, q) => p.hz - q.hz);
}

/** Schroeder frequency, Hz: f_s = 2000 sqrt(T/V). Below it single modes dominate (treat with position and EQ), above it the field is statistical. */
export const schroederFrequency = (rt60: number, volume: number) => 2000 * Math.sqrt(rt60 / volume);

/**
 * Critical distance, m: where direct and reverberant energy are equal, r_c = 0.057 sqrt(Q V / T) (Q = directivity factor:
 * 1 omni, 2 on a wall, ~5-10 for a horn). Beyond it moving the microphone changes the level little and the clarity a lot.
 */
export const criticalDistance = (volume: number, rt60: number, q = 1) => 0.057 * Math.sqrt((q * volume) / rt60);

/**
 * Intensity attenuation coefficient of air, 1/m (ISO 9613-1): the "m" of the 4mV term in Sabine/Eyring, m = alpha / (10 lg e)
 * with alpha in dB/m. 1 kHz at 20 °C, 50 % RH, 1 atm: alpha = 0.0047 dB/m; at 8 kHz it is ~0.1 dB/m, which is why large
 * halls lose their top end.
 */
export function airAbsorption(hz: number, temperatureC = 20, humidityPercent = 50, pressureKpa = 101.325): { dbPerMetre: number; m: number } {
  const T = temperatureC + 273.15, T0 = 293.15, T01 = 273.16, pr = 101.325, pa = pressureKpa / pr;
  const h = humidityPercent * 10 ** (-6.8346 * (T01 / T) ** 1.261 + 4.6151) / pa;
  const frO = pa * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h));
  const frN = pa * (T / T0) ** -0.5 * (9 + 280 * h * Math.exp(-4.17 * ((T / T0) ** (-1 / 3) - 1)));
  const f2 = hz * hz;
  const alpha = 8.686 * f2 * (1.84e-11 / pa * (T / T0) ** 0.5 + (T / T0) ** -2.5 * ((0.01275 * Math.exp(-2239.1 / T)) / (frO + f2 / frO) + (0.1068 * Math.exp(-3352 / T)) / (frN + f2 / frN)));
  return { dbPerMetre: alpha, m: alpha / (10 * Math.LOG10E) };
}

/**
 * Reverberation time from absorption, s. Sabine: T = 0.161 V / (A + 4mV), A = sum S_i a_i (m^2). Eyring: T = 0.161 V /
 * (-S ln(1 - a_mean) + 4mV). Sabine is good for a_mean below ~0.2; Eyring for absorptive rooms. `m` from airAbsorption (0 below ~1 kHz in small rooms).
 */
export function sabine(volume: number, absorptionArea: number, m = 0): number { return (0.161 * volume) / (absorptionArea + 4 * m * volume); }
export function eyring(volume: number, surface: number, meanAlpha: number, m = 0): number {
  return (0.161 * volume) / (-surface * Math.log(1 - Math.min(0.999, meanAlpha)) + 4 * m * volume);
}
