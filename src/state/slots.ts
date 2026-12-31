import { MAX_ANALYSIS_SECONDS, MAX_SLOTS } from '../analysis/constants';
import { t } from '../lib/lang';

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

/** A slot's or a result's name as shown. It is stored in English, so scans made in one language read well in the other. */
export function labelText(label: string): string {
  const slot = /^Slot (\d+)$/.exec(label);
  if (slot) return t('Slot {n}', { n: slot[1] });
  return ({ 'Whole file': t('Whole file'), 'Whole file (first 60 s)': t('Whole file (first 60 s)'), Excluded: t('Excluded') } as Record<string, string>)[label] ?? label;
}

export const isFull = (slots: Slot[], cap = MAX_SLOTS) => slots.length >= cap;

export function addSlot(slots: Slot[], r: Region, name?: string, cap = MAX_SLOTS): Slot[] {
  if (isFull(slots, cap)) throw new Error(t('All {cap} slots are in use. Delete one first.', { cap }));
  // Slots are numbered "Slot 1", "Slot 2"... (the first number not in use). Not letters: A-G read as note names (A = La).
  const used = new Set(slots.map((s) => s.name));
  let n = 1;
  while (used.has(`Slot ${n}`)) n++;
  return [...slots, { id: crypto.randomUUID(), name: name?.trim() || `Slot ${n}`, ...r }];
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
      // a single letter (the short-lived A-D naming) reads as a note name: it becomes "Slot n"
      .map((s, i) => ({ id: s.id, name: typeof s.name === 'string' && s.name.trim() && !/^[A-H]$/.test(s.name.trim()) ? s.name.trim().slice(0, 40) : `Slot ${i + 1}`, start: s.start, end: s.end }));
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

/**
 * Everything outside the given regions (the saved slots), in time order: the gaps between them, before the first and
 * after the last. Overlapping slots count once. Gaps shorter than `minGap` seconds are dropped (they would only add joins).
 * The total is cut to `max` seconds (60, the per-analysis limit), from the start of the file.
 */
export function excludedRegions(regions: Region[], duration: number, max = MAX_ANALYSIS_SECONDS, minGap = 0.25): Region[] {
  const sorted = regions.map((r) => ({ start: Math.max(0, Math.min(r.start, r.end)), end: Math.min(duration, Math.max(r.start, r.end)) })).sort((a, b) => a.start - b.start);
  const out: Region[] = [];
  let t = 0, total = 0;
  const take = (start: number, end: number) => {
    if (end - start < minGap || total >= max) return;
    const e = Math.min(end, start + (max - total));
    out.push({ start, end: e }); total += e - start;
  };
  for (const r of sorted) { if (r.start > t) take(t, r.start); t = Math.max(t, r.end); }
  if (duration > t) take(t, duration);
  return out;
}
export const totalSeconds = (rs: Region[]) => rs.reduce((s, r) => s + r.end - r.start, 0);
