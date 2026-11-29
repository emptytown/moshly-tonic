/**
 * Measurement-microphone calibration of the Tonic engine.
 *
 * Calibration files (miniDSP UMIK, Dayton, Earthworks, REW and Smaart style) are text: one point per line,
 * "frequency  dB  [phase°]", separated by spaces, tabs, commas or semicolons. Header and comment lines are skipped; a
 * miniDSP-style "Sens Factor =-1.2dB" header is read as the sensitivity. The curve is the microphone's deviation from
 * flat, so the true pressure is the measured one divided by it.
 */
import type { TransferResult } from './measure';

export interface CalPoint { f: number; db: number; deg?: number }
export interface MicCalibration { points: CalPoint[]; sensitivityDb?: number }

export function parseCalibration(text: string): MicCalibration {
  const points: CalPoint[] = [];
  let sensitivityDb: number | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const sens = /sens(?:itivity)?\s*factor\s*=\s*(-?\d+(?:\.\d+)?)\s*db/i.exec(line);
    if (sens) { sensitivityDb = Number(sens[1]); continue; }
    if (!line || /^[*#;"'/a-z]/i.test(line)) continue;
    const parts = line.split(/[\s,;]+/).map(Number);
    if (parts.length < 2 || !parts.slice(0, 2).every(Number.isFinite) || parts[0] <= 0) continue;
    points.push(Number.isFinite(parts[2]) ? { f: parts[0], db: parts[1], deg: parts[2] } : { f: parts[0], db: parts[1] });
  }
  points.sort((a, b) => a.f - b.f);
  if (points.length < 2) throw new Error('Calibration file has fewer than two frequency points');
  return { points, sensitivityDb };
}

/** Correction at f: linear in log-frequency between points, held flat beyond the ends. */
export function calibrationAt(cal: MicCalibration, f: number): { db: number; deg: number } {
  const p = cal.points;
  if (f <= p[0].f) return { db: p[0].db, deg: p[0].deg ?? 0 };
  if (f >= p[p.length - 1].f) return { db: p[p.length - 1].db, deg: p[p.length - 1].deg ?? 0 };
  let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].f <= f) lo = m; else hi = m; }
  const t = Math.log(f / p[lo].f) / Math.log(p[hi].f / p[lo].f);
  return { db: p[lo].db + t * (p[hi].db - p[lo].db), deg: (p[lo].deg ?? 0) + t * ((p[hi].deg ?? 0) - (p[lo].deg ?? 0)) };
}

/**
 * Removes the microphone's own response from a measurement: Y' = Y / C(f), so Gxy' = Gxy / C and Gyy' = Gyy / |C|².
 * Coherence is unchanged. Most files carry magnitude only; their phase is then left as measured.
 */
export function applyCalibration(r: TransferResult, cal: MicCalibration): TransferResult {
  const out: TransferResult = { ...r, gyy: r.gyy.slice(), gxyRe: r.gxyRe.slice(), gxyIm: r.gxyIm.slice() };
  for (let k = 0; k < r.gxx.length; k++) {
    const c = calibrationAt(cal, Math.max(k, 1) * r.binHz);
    const g = 10 ** (-c.db / 20), ph = (-c.deg * Math.PI) / 180, cs = Math.cos(ph), sn = Math.sin(ph);
    const re = r.gxyRe[k], im = r.gxyIm[k];
    out.gxyRe[k] = g * (re * cs - im * sn);
    out.gxyIm[k] = g * (re * sn + im * cs);
    out.gyy[k] = r.gyy[k] * g * g;
  }
  return out;
}
