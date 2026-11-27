import { useEffect, useRef } from 'preact/hooks';
import { minMax } from '../audio/decode';
import { MAX_ANALYSIS_SECONDS } from '../analysis/constants';
import { clampRegion, fmtTime, regionSeconds, type Region, type Slot } from '../state/slots';

export const SLOT_COLORS = ['#6B5CFF', '#C026D3', '#00E5FF'];
const DRAFT = '#E6E7EB';
const IDLE = 'rgba(123,127,147,0.55)';
const TOP = 30; // lane for region labels

export interface View { start: number; end: number }
interface Props {
  audio: AudioBuffer;
  slots: Slot[];
  draft: Region | null;
  editingId: string | null;
  playhead: number;
  view: View;
  onView(v: View): void;
  onDraft(r: Region | null): void;
  onSeek(t: number): void;
  /** Double tap / double click at time t. The parent decides: play the selection under it, or clear. */
  onDoubleTap(t: number): void;
}

const MIN_SPAN = 1;
export function clampView(v: View, duration: number): View {
  let span = Math.max(MIN_SPAN, Math.min(duration, v.end - v.start));
  let start = Math.max(0, Math.min(v.start, duration - span));
  return { start, end: start + span };
}

type Mode = 'none' | 'create' | 'start' | 'end' | 'move' | 'pinch';

export function Waveform({ audio, slots, draft, editingId, playhead, view, onView, onDraft, onSeek, onDoubleTap }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ audio, slots, draft, editingId, playhead, view });
  latest.current = { audio, slots, draft, editingId, playhead, view };
  const duration = audio.duration;

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const { slots, draft, editingId, playhead, view } = latest.current;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const span = view.end - view.start, pxs = w / span;
    const bodyY = TOP, bodyH = h - TOP;
    const x = (t: number) => (t - view.start) * pxs;
    g.fillStyle = '#141624'; g.beginPath(); g.roundRect(0, bodyY, w, bodyH, 10); g.fill();
    const data = latest.current.audio.getChannelData(0), sr = latest.current.audio.sampleRate;
    const regions: { r: Region; color: string }[] = slots.map((s, i) => ({ r: s, color: SLOT_COLORS[i % 3] }));
    const mid = bodyY + bodyH / 2;
    for (let px = 2; px < w; px += 8) {
      const t0 = view.start + px / pxs, t1 = view.start + (px + 5) / pxs;
      const [lo, hi] = minMax(data, t0 * sr, t1 * sr, 160);
      const amp = Math.max(Math.abs(lo), Math.abs(hi));
      const bh = Math.max(3, amp * bodyH * 0.9);
      const tc = (t0 + t1) / 2;
      let col = IDLE;
      const hit = regions.find(({ r }) => tc >= r.start && tc <= r.end);
      if (hit) col = hit.color;
      if (draft && tc >= draft.start && tc <= draft.end) col = editingId ? SLOT_COLORS[slots.findIndex((s) => s.id === editingId) % 3] : DRAFT;
      g.fillStyle = col; g.beginPath(); g.roundRect(px, mid - bh / 2, 5, bh, 2.5); g.fill();
    }
    g.font = '600 12px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    const label = (r: Region, color: string, text: string, fg: string) => {
      const tw = g.measureText(text).width + 20, lx = Math.max(0, Math.min(w - tw, x(r.start)));
      g.fillStyle = color; g.beginPath(); g.roundRect(lx, 3, tw, 22, 6); g.fill();
      g.fillStyle = fg; g.fillText(text, lx + 10, 14.5);
    };
    for (const [i, s] of slots.entries()) {
      const c = SLOT_COLORS[i % 3], x0 = x(s.start), x1 = x(s.end);
      if (x1 < 0 || x0 > w) { label({ start: view.start, end: view.start }, c, `${x1 < 0 ? '◂' : ''} ${i + 1}${x0 > w ? ' ▸' : ''}`, '#0E0F14'); continue; }
      g.fillStyle = c + '1f'; g.fillRect(x0, bodyY, x1 - x0, bodyH);
      g.strokeStyle = c; g.lineWidth = 1; g.strokeRect(x0 + 0.5, bodyY + 0.5, x1 - x0 - 1, bodyH - 1);
      if (s.id !== editingId) label(s, c, `${i + 1} · ${fmtTime(s.start)} – ${fmtTime(s.end)}`, '#0E0F14');
    }
    if (draft) {
      const c = editingId ? SLOT_COLORS[slots.findIndex((s) => s.id === editingId) % 3] : DRAFT;
      const x0 = x(draft.start), x1 = x(draft.end);
      g.fillStyle = c + '29'; g.fillRect(x0, bodyY, x1 - x0, bodyH);
      g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(x0, bodyY + 1, x1 - x0, bodyH - 2);
      for (const hx of [x0, x1]) { g.fillStyle = c; g.beginPath(); g.roundRect(hx - 5, bodyY, 10, bodyH, 5); g.fill(); g.fillStyle = '#0E0F14b3'; g.fillRect(hx - 1, mid - 11, 2, 22); }
      label(draft, c, `${fmtTime(draft.start)} – ${fmtTime(draft.end)} · ${regionSeconds(draft).toFixed(1)} s`, '#0E0F14');
    }
    if (playhead >= view.start && playhead <= view.end) { g.fillStyle = '#E6E7EB'; g.fillRect(x(playhead) - 1, bodyY, 2, bodyH); }
  };
  useEffect(draw);
  useEffect(() => { const ro = new ResizeObserver(draw); ro.observe(canvas.current!); return () => ro.disconnect(); }, []);

  /* ---- gestures: drag to select, drag handles, wheel / pinch to zoom, shift-wheel / two fingers to pan ---- */
  const st = useRef({ mode: 'none' as Mode, anchor: 0, grabDx: 0, pointers: new Map<number, { x: number; y: number }>(), pinch: { dist: 1, span: 1, mid: 0 }, moved: false, lastTap: { t: 0, x: 0 } });
  const px2t = (clientX: number) => { const r = canvas.current!.getBoundingClientRect(); const v = latest.current.view; return v.start + ((clientX - r.left) / r.width) * (v.end - v.start); };
  const setDraft = (r: Region, anchor: 'start' | 'end') => onDraft(clampRegion(r, duration, anchor));

  const zoomAround = (factor: number, clientX: number) => {
    const v = latest.current.view; const t = px2t(clientX); const r = canvas.current!.getBoundingClientRect();
    const frac = (clientX - r.left) / r.width; const span = (v.end - v.start) * factor;
    onView(clampView({ start: t - frac * span, end: t - frac * span + span }, duration));
  };

  const down = (e: PointerEvent) => {
    const s = st.current; canvas.current!.setPointerCapture(e.pointerId); s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()]; const v = latest.current.view;
      s.mode = 'pinch'; s.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, span: v.end - v.start, mid: px2t((a.x + b.x) / 2) }; return;
    }
    if (s.pointers.size > 2) return;
    const t = px2t(e.clientX), pxs = canvas.current!.clientWidth / (latest.current.view.end - latest.current.view.start);
    const d = latest.current.draft; s.moved = false;
    if (d && Math.abs(t - d.start) * pxs < 9) s.mode = 'start';
    else if (d && Math.abs(t - d.end) * pxs < 9) s.mode = 'end';
    else if (d && t > d.start && t < d.end) { s.mode = 'move'; s.grabDx = t - d.start; }
    else { s.mode = 'create'; s.anchor = t; }
  };
  const move = (e: PointerEvent) => {
    const s = st.current; if (!s.pointers.has(e.pointerId)) return;
    const prev = s.pointers.get(e.pointerId)!; s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.mode === 'pinch' && s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()]; const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1; const r = canvas.current!.getBoundingClientRect();
      const span = Math.max(MIN_SPAN, Math.min(duration, s.pinch.span * (s.pinch.dist / dist))); const frac = ((a.x + b.x) / 2 - r.left) / r.width;
      onView(clampView({ start: s.pinch.mid - frac * span, end: s.pinch.mid - frac * span + span }, duration)); return;
    }
    if (Math.abs(e.clientX - prev.x) > 0) s.moved = true;
    const t = Math.max(0, Math.min(duration, px2t(e.clientX))); const d = latest.current.draft;
    if (s.mode === 'create' && Math.abs(t - s.anchor) > 0.05) setDraft({ start: Math.min(s.anchor, t), end: Math.max(s.anchor, t) }, t >= s.anchor ? 'end' : 'start');
    else if (s.mode === 'start' && d) setDraft({ start: t, end: d.end }, 'start');
    else if (s.mode === 'end' && d) setDraft({ start: d.start, end: t }, 'end');
    else if (s.mode === 'move' && d) { const len = d.end - d.start; const a = Math.max(0, Math.min(duration - len, t - s.grabDx)); onDraft({ start: a, end: a + len }); }
  };
  const up = (e: PointerEvent) => {
    const s = st.current; s.pointers.delete(e.pointerId);
    if (s.pointers.size === 0) {
      // A tap is a press that did not drag, on empty waveform or inside a selection (not on a handle).
      if ((s.mode === 'create' || s.mode === 'move') && !s.moved) {
        const now = e.timeStamp, t = px2t(e.clientX);
        if (now - s.lastTap.t < 320 && Math.abs(e.clientX - s.lastTap.x) < 24) { s.lastTap = { t: 0, x: 0 }; onDoubleTap(t); }
        else { s.lastTap = { t: now, x: e.clientX }; onSeek(t); }
      }
      s.mode = 'none';
    }
    else if (s.pointers.size === 1) s.mode = 'none';
  };

  useEffect(() => {
    const c = canvas.current!;
    const wheel = (e: WheelEvent) => {
      const v = latest.current.view;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAround(Math.exp(e.deltaY * 0.01), e.clientX); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault(); const dt = ((e.shiftKey ? e.deltaY : e.deltaX) / c.clientWidth) * (v.end - v.start);
        onView(clampView({ start: v.start + dt, end: v.end + dt }, duration));
      }
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [duration]);

  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { onDraft(null); return; }
    const d = latest.current.draft; if (!d) return;
    const step = e.shiftKey ? 1 : 0.1; const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return; e.preventDefault();
    if (e.altKey) setDraft({ start: d.start, end: d.end + dir * step }, 'end'); else setDraft({ start: d.start + dir * step, end: d.end + dir * step }, 'end');
  };

  return (
    <canvas
      ref={canvas} class="wave" tabIndex={0} role="application"
      aria-label={`Waveform. Drag to select up to ${MAX_ANALYSIS_SECONDS} seconds. Arrow keys move the selection, Alt plus arrows resize it. Ctrl plus scroll or pinch to zoom. Double-tap a selection to play it, double-tap elsewhere to clear. Escape clears.`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyDown={key}
    />
  );
}

/** Whole-file strip showing the visible window; drag it to pan, click to jump. */
export function Overview({ min, max, duration, slots, draft, view, onView }: { min: Float32Array; max: Float32Array; duration: number; slots: Slot[]; draft: Region | null; view: View; onView(v: View): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number | null>(null);
  const latest = useRef({ view, slots, draft }); latest.current = { view, slots, draft };
  const draw = () => {
    const c = ref.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    g.fillStyle = '#141624'; g.beginPath(); g.roundRect(0, 0, w, h, 6); g.fill();
    const x = (t: number) => (t / duration) * w;
    for (const [i, s] of latest.current.slots.entries()) { g.fillStyle = SLOT_COLORS[i % 3] + '59'; g.fillRect(x(s.start), 0, Math.max(2, x(s.end) - x(s.start)), h); }
    if (latest.current.draft) { g.fillStyle = '#E6E7EB40'; g.fillRect(x(latest.current.draft.start), 0, Math.max(2, x(latest.current.draft.end) - x(latest.current.draft.start)), h); }
    g.fillStyle = 'rgba(123,127,147,0.7)';
    for (let px = 0; px < w; px += 3) { const i = Math.min(min.length - 1, Math.floor((px / w) * min.length)); const a = Math.max(Math.abs(min[i]), Math.abs(max[i])) * h * 0.85 + 1; g.fillRect(px, h / 2 - a / 2, 2, a); }
    const v = latest.current.view; g.strokeStyle = '#E6E7EB'; g.lineWidth = 1.5; g.fillStyle = 'rgba(230,231,235,0.08)';
    g.beginPath(); g.roundRect(x(v.start) + 0.75, 0.75, Math.max(6, x(v.end) - x(v.start)) - 1.5, h - 1.5, 4); g.fill(); g.stroke();
  };
  useEffect(draw);
  useEffect(() => { const ro = new ResizeObserver(draw); ro.observe(ref.current!); return () => ro.disconnect(); }, []);
  const t = (cx: number) => { const r = ref.current!.getBoundingClientRect(); return ((cx - r.left) / r.width) * duration; };
  const span = view.end - view.start;
  const moveTo = (cx: number) => { const c = t(cx); onView(clampView({ start: c - span / 2, end: c + span / 2 }, duration)); };
  return (
    <canvas ref={ref} class="overview" aria-label="Overview of the whole file. Drag to move the visible window."
      onPointerDown={(e) => { ref.current!.setPointerCapture(e.pointerId); drag.current = e.pointerId; moveTo(e.clientX); }}
      onPointerMove={(e) => { if (drag.current === e.pointerId) moveTo(e.clientX); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} />
  );
}
