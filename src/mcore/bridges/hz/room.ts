/**
 * MCore bridge for Hz: what a room and a system tell you, in the terms a sound engineer uses. Impulse response in (from a sweep,
 * see core/measure/impulse), ISO 3382 parameters out, plus the room calculators and delay alignment with temperature.
 */
import { roomParametersByOctave, roomParameters, type RoomParameters } from '../../core/room/decay';
import { criticalDistance, delayForDistance, roomModes, schroederFrequency, speedOfSound, type RoomMode } from '../../core/room/physics';

export interface RoomReport {
  broadband: RoomParameters;
  octaves: ({ hz: number } & RoomParameters)[];
  /** T30 (else T20) at mid frequencies (500 Hz and 1 kHz averaged), s: the one reverberation time to quote. */
  rt60: number | null;
  /** With room dimensions: modes below the Schroeder frequency, the Schroeder frequency and the critical distance (omni source). */
  modes?: RoomMode[];
  schroederHz?: number;
  criticalDistanceM?: number;
}

export function roomReport(ir: ArrayLike<number>, sampleRate: number, dims?: { length: number; width: number; height: number; temperatureC?: number }): RoomReport {
  const oct = roomParametersByOctave(ir, sampleRate), rt60 = oct.mid.t30 ?? oct.mid.t20;
  const out: RoomReport = { broadband: roomParameters(ir, sampleRate), octaves: oct.bands, rt60 };
  if (dims && rt60) {
    const V = dims.length * dims.width * dims.height, fs = schroederFrequency(rt60, V);
    out.schroederHz = fs; out.criticalDistanceM = criticalDistance(V, rt60);
    out.modes = roomModes(dims.length, dims.width, dims.height, fs, dims.temperatureC);
  }
  return out;
}

/**
 * Delay for a fill or delay speaker, ms: the extra path from the main system to the listener, at the air temperature, plus
 * `haasMs` (a few ms, so the main system arrives first and the image stays on stage).
 */
export function alignmentDelay(mainToListenerM: number, fillToListenerM: number, temperatureC = 20, haasMs = 0): number {
  return Math.max(0, delayForDistance(mainToListenerM - fillToListenerM, temperatureC) + haasMs);
}

export { speedOfSound, delayForDistance };
