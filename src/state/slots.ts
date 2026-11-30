import { MAX_ANALYSIS_SECONDS, MAX_SLOTS } from '../analysis/constants';

export interface Region { start: number; end: number }
export interface Slot extends Region { id: string; name: string }

export const MIN_REGION_SECONDS = 0.25;
export const regionSeconds = (r: Region) => r.end - r.start;

/** Keeps a region inside the file, at least 0.25 s long and at most 60 s long. */
export function clampRegion(r: Region, duration: number, anchor: 'start' | 'end' = 'end'): Region {
  let { start, end } = r;
  start = Math.max(0, Math.min(start, duration));
  end = Math.max(0, Math.min(end, duration));
  if (end < start) [start, end] = [end, start];
  if (end - start > MAX_ANALYSIS_SECONDS) { if (anchor === 'end') end = start + MAX_ANALYSIS_SECONDS; else start = end - MAX_ANALYSIS_SECONDS; }
  if (end - start < MIN_REGION_SECONDS) { end = Math.min(duration, start + MIN_REGION_SECONDS); start = Math.max(0, end - MIN_REGION_SECONDS); }
  return { start, end };
}

/** Moves a region by `delta` seconds without changing its length: at the edge of the file it stops instead of shrinking. */
export function shiftRegion(r: Region, delta: number, duration: number): Region {
  const len = r.end - r.start;
  const start = Math.max(0, Math.min(Math.max(0, duration - len), r.start + delta));
  return { start, end: start + len };
}

/** A, B, ... Z, then AA, AB... */
export const slotLetter = (n: number): string => (n < 26 ? String.fromCharCode(65 + n) : slotLetter(Math.floor(n / 26) - 1) + slotLetter(n % 26));

export const isFull = (slots: Slot[], cap = MAX_SLOTS) => slots.length >= cap;

export function addSlot(slots: Slot[], r: Region, name?: string, cap = MAX_SLOTS): Slot[] {
  if (isFull(slots, cap)) throw new Error(`All ${cap} slots are in use. Delete one first.`);
  // Slots are lettered A, B, C... (the first letter not in use), as in the v2.5 design
  const used = new Set(slots.map((s) => s.name));
  let n = 0;
  while (used.has(slotLetter(n))) n++;
  return [...slots, { id: crypto.randomUUID(), name: name?.trim() || slotLetter(n), ...r }];
}
export const updateSlot = (slots: Slot[], id: string, r: Region): Slot[] => slots.map((s) => (s.id === id ? { ...s, ...r } : s));
export const renameSlot = (slots: Slot[], id: string, name: string): Slot[] => slots.map((s) => (s.id === id ? { ...s, name: name.trim().slice(0, 40) || s.name } : s));
export const removeSlot = (slots: Slot[], id: string): Slot[] => slots.filter((s) => s.id !== id);

/** Storage key for one file. Only a fingerprint of name, size and length is used, never audio. */
export const fingerprint = (name: string, size: number, duration: number) => `tonic.slots.v1:${name}|${size}|${duration.toFixed(3)}`;

export function loadSlots(key: string): Slot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(raw)) return [];
    // Stored text is not trusted: a hand-edited or older entry must not break the page (missing name) or draw backwards.
    return raw
      .filter((s) => s && typeof s.id === 'string' && Number.isFinite(s.start) && Number.isFinite(s.end) && s.start >= 0 && s.end > s.start)
      .slice(0, MAX_SLOTS)
      .map((s, i) => ({ id: s.id, name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : `Selection ${i + 1}`, start: s.start, end: s.end }));
  } catch { return []; }
}
export function saveSlots(key: string, slots: Slot[]): void {
  try { localStorage.setItem(key, JSON.stringify(slots)); } catch { /* private mode or quota: slots just won't persist */ }
}

export const fmtTime = (t: number, decimals = 1) => {
  if (!Number.isFinite(t) || t < 0) t = 0;
  // Round first, then split: 59.96 s must read 1:00.0, not 0:60.0.
  const unit = 10 ** decimals, r = Math.round(t * unit) / unit;
  const m = Math.floor(r / 60);
  return `${m}:${(r - m * 60).toFixed(decimals).padStart(decimals ? decimals + 3 : 2, '0')}`;
};
