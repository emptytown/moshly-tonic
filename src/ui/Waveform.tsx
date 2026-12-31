import { hex6, rgbOf, skinColor } from '../lib/skin';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { minMax } from '../audio/decode';
import { spectrogramPixels, type Spectrogram } from '@emptytown/mcore/music';
import { LAYERS, loadLayers, saveLayers, type Layers, type Look } from '../state/plan';
import { MAX_ANALYSIS_SECONDS } from '../analysis/constants';
import { clampRegion, fmtTime, labelText, regionSeconds, shiftRegion, type Region, type Slot } from '../state/slots';
import { t } from '../lib/lang';

/** Colours of the canvases, from the Neo Brut Tonic skin (skins/tonic.css); re-read when the skin or its mode changes. */
let palCache: ReturnType<typeof readPalette> | null = null;
function readPalette() {
  const c = (n: string, f: string) => hex6(skinColor(n, f), f);
  const ink = c('--nb-ink', '#E6E7EB');
  return {
    slots: [c('--tonic-slot-1', '#C575F8'), c('--tonic-slot-2', '#6FE3FF'), c('--tonic-slot-3', '#FFC24D'), c('--tonic-slot-4', '#FF8FB1')],
    draft: c('--tonic-draft', ink), ink, inkRgb: rgbOf(ink, [230, 231, 235]), on: c('--tonic-on', '#111111'),
    bg: c('--tonic-wave-bg', '#111111'), low: rgbOf(c('--tonic-wave-low', '#8C7BFF')), mid: rgbOf(c('--tonic-wave-mid', '#C575F8')), high: rgbOf(c('--tonic-wave-high', '#6FE3FF')),
  };
}
if (typeof window !== 'undefined') window.addEventListener('moshly:skin', () => { palCache = null; });
const pal = () => (palCache ??= readPalette());
const rgba = (rgb: [number, number, number], a: number) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
/** Slot colours (hex) in slot order. */
export const slotColor = (i: number) => pal().slots[i % 4];
const TOP = 30; // lane for region labels
const LAYER_LABEL: Record<Layers, string> = { spectrum: t('Spectrum'), wave: t('Wave'), both: t('Both') };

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
  /** Carrying the selection away (to drop it on a slot): starts on its label, or when a press inside it goes clearly down. */
  onCarry?(phase: 'start' | 'move' | 'end', clientX: number, clientY: number): void;
  /** Chance (0..1) that each selection's key comes out right (MCore music bridge, viability); drawn inside it. null = not known yet. */
  viability?: { draft: number | null; slots: (number | null)[] };
  /** Simplified: the luminous envelope on its own. Complicated: the same, plus the spectrogram behind it and a grid. */
  look: Look;
  spectro: Spectrogram | null;
}

const MIN_SPAN = 1;
export function clampView(v: View, duration: number): View {
  let span = Math.min(duration, Math.max(MIN_SPAN, v.end - v.start)); // a one-shot shorter than MIN_SPAN still fits exactly
  let start = Math.max(0, Math.min(v.start, duration - span));
  return { start, end: start + span };
}

type Mode = 'none' | 'create' | 'start' | 'end' | 'move' | 'pinch' | 'carry' | 'label';

/** How far, in CSS pixels, a press may land from a selection edge and still grab it. A fingertip covers ~40 px, a mouse pointer 1. */
export const gripRadius = (pointerType: string) => (pointerType === 'touch' ? 28 : pointerType === 'pen' ? 18 : 10);
/** Movement, in CSS pixels, before a press outside the selection starts a new one (so a shaky tap never replaces the selection). */
export const createDeadZone = (pointerType: string) => (pointerType === 'touch' ? 12 : 4);

/**
 * What a press at x does to the current selection [x0, x1] (all in pixels): grab the nearer edge when within the grip radius,
 * move the selection when inside it, and also grab the nearer edge when the press is just outside it (up to twice the radius),
 * because missing a thin handle by a few pixels must not throw the selection away. Only a press clearly away from the selection
 * starts a new one.
 */
/** How close to a handle line a finger must land to move that edge (the knob is 18 px, the bar 6 px). */
export const EDGE_TOUCH = 14;

export function pickGrip(x: number, x0: number, x1: number, pointerType: string): 'start' | 'end' | 'move' | 'create' {
  const r = gripRadius(pointerType), ds = Math.abs(x - x0), de = Math.abs(x - x1);
  const nearer: 'start' | 'end' = ds < de || (ds === de && x < (x0 + x1) / 2) ? 'start' : 'end';
  // A finger never loses the selection. On the handle lines (within EDGE_TOUCH px) it moves that edge; inside the selection it
  // moves the whole selection (or, going down, carries it to a slot), however narrow; outside it drives the nearer handle.
  // A new selection needs Clear first. A mouse keeps the desktop habits (drag inside moves, away creates).
  if (pointerType !== 'mouse') {
    if (Math.min(ds, de) <= EDGE_TOUCH) return nearer;
    return x > x0 && x < x1 ? 'move' : nearer;
  }
  if (Math.min(ds, de) <= r) return nearer;
  if (x > x0 && x < x1) return 'move';
  if (Math.min(ds, de) <= 2 * r) return nearer;
  return 'create';
}

export function Waveform({ audio, slots, draft, editingId, playhead, view, onView, onDraft, onSeek, onDoubleTap, onCarry, viability, look, spectro }: Props) {
  /** Where the selection's label chip was last drawn, canvas CSS px (it is the handle that carries the selection to a slot). */
  const draftLabel = useRef<{ x0: number; x1: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const spectroCanvas = useMemo(() => {
    if (!spectro) return null;
    const c = document.createElement('canvas'); c.width = spectro.cols; c.height = spectro.bands;
    c.getContext('2d')!.putImageData(new ImageData(spectrogramPixels(spectro), spectro.cols, spectro.bands), 0, 0);
    return c;
  }, [spectro]);
  // Complicated: which reading the chart shows. The switch sits in the label lane, so nothing around the chart moves.
  const [layers, setLayersState] = useState<Layers>(loadLayers);
  const setLayers = (l: Layers) => { setLayersState(l); saveLayers(l); };
  const layerBar = useRef<HTMLDivElement>(null);
  const showLayers = look === 'complex' && !!spectroCanvas;
  const latest = useRef({ audio, slots, draft, editingId, playhead, view, look, spectroCanvas, layers, showLayers });
  latest.current = { audio, slots, draft, editingId, playhead, view, look, spectroCanvas, layers, showLayers };
  const duration = audio.duration;

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const { slots, draft, editingId, playhead, view, look, spectroCanvas, layers, showLayers } = latest.current;
    const complex = look === 'complex';
    const showSpec = complex && !!spectroCanvas && layers !== 'wave';
    const showWave = !complex || !spectroCanvas || layers !== 'spectrum';
    // Labels start right of the layer switch, so it never covers them.
    const inset = showLayers && layerBar.current ? layerBar.current.offsetWidth + 8 : 0;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (!(w > 0 && h > 0)) return; // hidden or collapsed: nothing to draw (and NaN gradient stops would throw)
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const span = view.end - view.start, pxs = w / span;
    const bodyY = TOP, bodyH = h - TOP;
    const x = (t: number) => (t - view.start) * pxs;
    // Background: deep vertical gradient with a faint grid, clipped to a rounded panel.
    const bg = g.createLinearGradient(0, bodyY, 0, bodyY + bodyH); bg.addColorStop(0, pal().bg); bg.addColorStop(1, pal().bg);
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, bodyY, w, bodyH, 12); g.fill();
    g.save(); g.beginPath(); g.roundRect(0, bodyY, w, bodyH, 12); g.clip();
    const mid = bodyY + bodyH / 2;
    if (showSpec && spectroCanvas) {
      const dur = latest.current.audio.duration, sx = (view.start / dur) * spectroCanvas.width, sw = Math.max(1, ((view.end - view.start) / dur) * spectroCanvas.width);
      g.imageSmoothingEnabled = true; g.globalAlpha = 1; g.drawImage(spectroCanvas, sx, 0, sw, spectroCanvas.height, 0, bodyY, w, bodyH); g.globalAlpha = 1;
    }
    if (showSpec) {
      g.font = '500 10px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
      for (const hz of [100, 1000, 10000]) {
        const yy = bodyY + bodyH * (1 - Math.log(hz / 40) / Math.log(16000 / 40));
        g.strokeStyle = rgba(pal().inkRgb, 0.07); g.lineWidth = 1; g.beginPath(); g.moveTo(34, Math.round(yy) + 0.5); g.lineTo(w, Math.round(yy) + 0.5); g.stroke();
        g.fillStyle = rgba(pal().inkRgb, 0.55); g.fillText(hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`, 8, yy - 7);
      }
    }
    g.lineWidth = 1; g.strokeStyle = rgba(pal().inkRgb, 0.05);
    if (complex) for (const f of [0, -0.5, 0.5]) { const yy = Math.round(mid + f * bodyH * 0.92) + 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(w, yy); g.stroke(); }
    const niceStep = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((st) => st * pxs >= 90) ?? 600;
    g.strokeStyle = rgba(pal().inkRgb, 0.035);
    if (complex) for (let t = Math.ceil(view.start / niceStep) * niceStep; t < view.end; t += niceStep) { const xx = Math.round(x(t)) + 0.5; g.beginPath(); g.moveTo(xx, bodyY); g.lineTo(xx, bodyY + bodyH); g.stroke(); }

    // Envelope, one column per 2 px: smooth min/max shape coloured by brightness (zero-crossing rate: bassy = violet, bright = cyan).
    const data = latest.current.audio.getChannelData(0), sr = latest.current.audio.sampleRate;
    const STEP = 2, n = Math.ceil(w / STEP) + 1;
    const hiA = new Float32Array(n), loA = new Float32Array(n), brA = new Float32Array(n), rmsA = new Float32Array(n);
    // RMS over at least 10 ms around each column (so zoomed in it still means "energy", not the sample), at most 256 reads.
    const rmsHalf = Math.max(STEP / pxs / 2, 0.005) * sr;
    for (let i = 0; i < n; i++) {
      const t0 = view.start + (i * STEP) / pxs, t1 = t0 + STEP / pxs;
      const [l, hh] = minMax(data, t0 * sr, t1 * sr, 96);
      hiA[i] = hh; loA[i] = l;
      if (complex) {
        const c0 = ((t0 + t1) / 2) * sr, a = Math.max(0, Math.floor(c0 - rmsHalf)), b = Math.min(data.length, Math.ceil(c0 + rmsHalf));
        const stride = Math.max(1, Math.floor((b - a) / 256)); let ss = 0, cnt = 0;
        for (let k = a; k < b; k += stride) { ss += data[k] * data[k]; cnt++; }
        rmsA[i] = cnt ? Math.sqrt(ss / cnt) : 0;
      }
      const s0 = Math.max(0, Math.min(data.length - 193, Math.floor(t0 * sr)));
      let zc = 0; for (let k = 1; k < 192; k++) if ((data[s0 + k] >= 0) !== (data[s0 + k - 1] >= 0)) zc++;
      brA[i] = zc / 192;
    }
    const smooth = (a: Float32Array, r: number) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { let sum = 0, c = 0; for (let k = -r; k <= r; k++) { const j = i + k; if (j >= 0 && j < a.length) { sum += a[j]; c++; } } o[i] = sum / c; } return o; };
    const hiS = smooth(hiA, 1), loS = smooth(loA, 1), brS = smooth(brA, 6), rmsS = smooth(rmsA, 1);
    const shape = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72, amp = bodyH * 0.47;
    const outline = new Path2D(), core = new Path2D();
    for (let i = 0; i < n; i++) { const xx = i * STEP, yy = mid - shape(hiS[i]) * amp; i ? outline.lineTo(xx, yy) : outline.moveTo(xx, yy); }
    for (let i = n - 1; i >= 0; i--) outline.lineTo(i * STEP, mid - shape(loS[i]) * amp);
    outline.closePath();
    for (let i = 0; i < n; i++) { const xx = i * STEP, yy = mid - shape(hiS[i]) * amp * 0.42; i ? core.lineTo(xx, yy) : core.moveTo(xx, yy); }
    for (let i = n - 1; i >= 0; i--) core.lineTo(i * STEP, mid - shape(loS[i]) * amp * 0.42);
    core.closePath();
    // Complicated: the inner band is the true RMS (mean energy), symmetric about the centre line.
    const rmsBand = new Path2D();
    if (complex) {
      for (let i = 0; i < n; i++) { const xx = i * STEP, yy = mid - shape(rmsS[i]) * amp; i ? rmsBand.lineTo(xx, yy) : rmsBand.moveTo(xx, yy); }
      for (let i = n - 1; i >= 0; i--) rmsBand.lineTo(i * STEP, mid + shape(rmsS[i]) * amp);
      rmsBand.closePath();
    }
    const tint = (br: number, a: number) => { const t = Math.max(0, Math.min(1, (br - 0.02) / 0.16)); const u = t < 0.5 ? t * 2 : (t - 0.5) * 2; const P = pal(), A = t < 0.5 ? P.low : P.mid, B = t < 0.5 ? P.mid : P.high; return `rgba(${Math.round(A[0] + (B[0] - A[0]) * u)},${Math.round(A[1] + (B[1] - A[1]) * u)},${Math.round(A[2] + (B[2] - A[2]) * u)},${a})`; };
    // Colour that follows the brightness of the sound is information, so it belongs to the Complicated look; Simplified keeps one hue.
    const hGrad = (a: number) => { const gr = g.createLinearGradient(0, 0, w, 0); for (let i = 0; i < n; i += 8) gr.addColorStop(Math.min(1, (i * STEP) / w), tint(complex ? brS[i] : 0.03, a)); return gr; };
    const regions: { r: Region; color: string }[] = slots.map((sl, i) => ({ r: sl, color: slotColor(i) }));
    // Complicated: peak = thin high-contrast outline, RMS = the filled band inside it.
    const peakLine = (halo: number) => {
      g.lineJoin = 'round';
      if (halo) { g.lineWidth = 3; g.strokeStyle = rgba(rgbOf(pal().bg), halo); g.stroke(outline); }
      g.lineWidth = 1; g.strokeStyle = rgba(pal().inkRgb, 0.92); g.stroke(outline);
    };
    if (showWave && showSpec) {
      // Both: the spectrum keeps all the colour (as in RX and Sonic Visualiser); the waveform is only its peak outline, a thin
      // white line with a dark halo so it reads on bright partials. No fill, RMS or colour here: those live in the Wave view.
      peakLine(0.55);
    } else if (showWave && complex) {
      g.shadowColor = rgba(pal().low, 0.55); g.shadowBlur = 14;
      g.fillStyle = hGrad(0.7); g.fill(rmsBand);
      g.shadowBlur = 0;
      g.fillStyle = hGrad(0.08); g.fill(outline);
      peakLine(0);
    } else if (showWave) {
      g.shadowColor = rgba(pal().low, 0.55); g.shadowBlur = 14;
      g.fillStyle = hGrad(showSpec ? 0.34 : 0.5); g.fill(outline);
      g.shadowBlur = 0;
      g.fillStyle = rgba(pal().inkRgb, 0.10); g.fill(core);
      g.lineWidth = 1.2; g.strokeStyle = hGrad(0.95); g.stroke(outline);
    }
    // Inside a selection the same shape glows brighter, so the chosen region reads as "lit".
    const lit = showWave && !showSpec ? [...regions.map((q) => q.r), ...(draft ? [draft] : [])] : [];
    for (const r of lit) {
      const x0 = x(r.start), x1 = x(r.end); if (x1 < 0 || x0 > w) continue;
      g.save(); g.beginPath(); g.rect(x0, bodyY, x1 - x0, bodyH); g.clip(); g.globalCompositeOperation = 'lighter';
      if (complex) { g.fillStyle = hGrad(0.3); g.fill(rmsBand); g.fillStyle = rgba(pal().inkRgb, 0.05); g.fill(outline); }
      else { g.fillStyle = hGrad(0.3); g.fill(outline); g.fillStyle = rgba(pal().inkRgb, 0.08); g.fill(core); }
      g.restore();
    }
    g.restore();
    g.font = '600 12px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    const label = (r: Region, color: string, text: string, fg: string) => {
      const tw = g.measureText(text).width + 20, lx = Math.max(inset, Math.min(w - tw, x(r.start)));
      if (r === draft) draftLabel.current = { x0: lx, x1: lx + tw };
      g.fillStyle = color; g.beginPath(); g.roundRect(lx, 3, tw, 22, 6); g.fill();
      // dark text on light label colours, white on dark ones (the draft is ink-coloured: black in the light mode)
      const [r0, g0, b0] = rgbOf(color); g.fillStyle = (0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0) / 255 > 0.5 ? fg : '#ffffff'; g.fillText(text, lx + 10, 14.5);
    };
    // Viability inside a selection, top left (Figma "Waveform + selections"): a small tracked label over a loud number.
    const viab = (x0: number, x1: number, v: number | null | undefined) => {
      if (v == null || x1 - Math.max(0, x0) < 70) return;
      const lx = Math.max(0, x0) + 8;
      g.save(); g.shadowColor = rgba(rgbOf(pal().bg), 0.9); g.shadowBlur = 6; g.fillStyle = pal().ink; g.textBaseline = 'alphabetic';
      g.font = '800 10px "Inter Tight", Inter, system-ui, sans-serif'; if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '1px';
      g.fillText(t('VIABILITY'), lx, bodyY + 18);
      if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
      g.font = '900 24px "Inter Tight", Inter, system-ui, sans-serif'; g.fillText(`${Math.round(v * 100)}%`, lx, bodyY + 44);
      g.restore();
    };
    for (const [i, s] of slots.entries()) {
      const c = slotColor(i), x0 = x(s.start), x1 = x(s.end);
      if (x1 < 0 || x0 > w) { label({ start: view.start, end: view.start }, c, `${x1 < 0 ? '◂' : ''} ${labelText(s.name)}${x0 > w ? ' ▸' : ''}`, pal().on); continue; }
      const vg = g.createLinearGradient(0, bodyY, 0, bodyY + bodyH); vg.addColorStop(0, c + '30'); vg.addColorStop(1, c + '0a');
      g.fillStyle = vg; g.fillRect(x0, bodyY, x1 - x0, bodyH);
      g.strokeStyle = c + 'b0'; g.lineWidth = 1; g.strokeRect(x0 + 0.5, bodyY + 0.5, x1 - x0 - 1, bodyH - 1);
      if (s.id !== editingId) { label(s, c, `${labelText(s.name)} · ${fmtTime(s.start)} – ${fmtTime(s.end)}${complex ? ` · ${regionSeconds(s).toFixed(1)} s` : ''}`, pal().on); viab(x0, x1, viability?.slots[i]); }
    }
    if (draft) {
      const c = editingId ? slotColor(slots.findIndex((s) => s.id === editingId)) : pal().draft;
      const x0 = x(draft.start), x1 = x(draft.end);
      const vg2 = g.createLinearGradient(0, bodyY, 0, bodyY + bodyH); vg2.addColorStop(0, c + '3a'); vg2.addColorStop(1, c + '10');
      g.fillStyle = vg2; g.fillRect(x0, bodyY, x1 - x0, bodyH);
      g.save(); g.shadowColor = c; g.shadowBlur = 10; g.strokeStyle = c; g.lineWidth = 1.5; g.strokeRect(x0, bodyY + 1, x1 - x0, bodyH - 2); g.restore();
      for (const hx of [x0, x1]) { g.save(); g.shadowColor = c; g.shadowBlur = 12; g.fillStyle = c; g.beginPath(); g.roundRect(hx - 3, bodyY + 4, 6, bodyH - 8, 3); g.fill(); g.restore(); g.fillStyle = c; g.beginPath(); g.arc(hx, mid, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = pal().on + 'b3'; g.fillRect(hx - 0.75, mid - 5, 1.5, 10); }
      label(draft, c, `${fmtTime(draft.start)} – ${fmtTime(draft.end)}${complex ? ` · ${regionSeconds(draft).toFixed(1)} s` : ''}`, pal().on);
      viab(x0, x1, viability?.draft);
    }
    if (playhead >= view.start && playhead <= view.end) { g.save(); g.shadowColor = rgba(pal().inkRgb, 0.9); g.shadowBlur = 8; g.fillStyle = pal().ink; g.fillRect(x(playhead) - 0.75, bodyY, 1.5, bodyH); g.restore(); }
  };
  useEffect(draw);
  useEffect(() => { if (typeof document !== 'undefined') void document.fonts?.ready.then(draw); }, [showLayers]); // the switch's width moves the labels
  useEffect(() => { const ro = new ResizeObserver(draw); ro.observe(canvas.current!); return () => ro.disconnect(); }, []);

  /* ---- gestures: drag to select, drag handles, wheel / pinch to zoom, shift-wheel / two fingers to pan ---- */
  const st = useRef({ mode: 'none' as Mode, anchor: 0, anchorX: 0, anchorY: 0, edgeOffset: 0, pressDraft: null as Region | null, dead: 4, armed: false, grabDx: 0, pointers: new Map<number, { x: number; y: number }>(), pinch: { dist: 1, span: 1, mid: 0 }, moved: false, lastTap: { t: 0, x: 0 } });
  const px2t = (clientX: number) => { const r = canvas.current!.getBoundingClientRect(); const v = latest.current.view; return v.start + ((clientX - r.left) / r.width) * (v.end - v.start); };
  const setDraft = (r: Region, anchor: 'start' | 'end') => onDraft(clampRegion(r, duration, anchor));

  const zoomAround = (factor: number, clientX: number) => {
    const v = latest.current.view; const t = px2t(clientX); const r = canvas.current!.getBoundingClientRect();
    const frac = (clientX - r.left) / r.width; const span = (v.end - v.start) * factor;
    onView(clampView({ start: t - frac * span, end: t - frac * span + span }, duration));
  };

  /** While a finger is on the waveform, iOS must not start a text selection (or its loupe) around it: that steals the gesture. */
  const noSelect = (ev: Event) => ev.preventDefault();
  const holdSelection = (on: boolean) => {
    if (on) { document.addEventListener('selectstart', noSelect); window.getSelection?.()?.removeAllRanges(); document.documentElement.classList.add('wave-dragging'); }
    else { document.removeEventListener('selectstart', noSelect); document.documentElement.classList.remove('wave-dragging'); }
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') e.preventDefault(); // no long-press selection or callout on touch and pen
    holdSelection(true);
    const s = st.current; canvas.current!.setPointerCapture(e.pointerId); s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()]; const v = latest.current.view;
      s.mode = 'pinch'; s.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, span: v.end - v.start, mid: px2t((a.x + b.x) / 2) }; return;
    }
    if (s.pointers.size > 2) return;
    const t = px2t(e.clientX), r = canvas.current!.getBoundingClientRect(), v = latest.current.view;
    const toPx = (tt: number) => r.left + ((tt - v.start) / (v.end - v.start)) * r.width;
    const d = latest.current.draft; s.moved = false;
    const grip = d ? pickGrip(e.clientX, toPx(d.start), toPx(d.end), e.pointerType) : 'create';
    if (grip === 'move') s.grabDx = t - d!.start;
    s.mode = grip; s.anchor = t; s.anchorX = e.clientX; s.anchorY = e.clientY; s.pressDraft = d; s.dead = createDeadZone(e.pointerType); s.armed = false;
    // the handle follows the finger by how far it moves (it does not jump to where the finger landed)
    s.edgeOffset = d && (grip === 'start' || grip === 'end') ? t - (grip === 'start' ? d.start : d.end) : 0;
    // A press on the selection's label picks the selection up (to drop it on a slot).
    const lb = draftLabel.current, ly = e.clientY - r.top, lx = e.clientX - r.left;
    if (d && lb && ly >= 0 && ly <= 28 && lx >= lb.x0 && lx <= lb.x1) { s.mode = 'label'; s.moved = true; s.grabDx = t - d.start; }
  };
  const move = (e: PointerEvent) => {
    const s = st.current; if (!s.pointers.has(e.pointerId)) return;
    const prev = s.pointers.get(e.pointerId)!; s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.mode === 'pinch' && s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()]; const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1; const r = canvas.current!.getBoundingClientRect();
      const span = Math.max(MIN_SPAN, Math.min(duration, s.pinch.span * (s.pinch.dist / dist))); const frac = ((a.x + b.x) / 2 - r.left) / r.width;
      onView(clampView({ start: s.pinch.mid - frac * span, end: s.pinch.mid - frac * span + span }, duration)); return;
    }
    if (s.mode === 'carry') { onCarry?.('move', e.clientX, e.clientY); return; }
    // The selection's label: sideways moves the whole selection, down carries it to a slot.
    if (s.mode === 'label') {
      const ddx = Math.abs(e.clientX - s.anchorX), ddy = Math.abs(e.clientY - s.anchorY);
      if (ddy > 14 && ddy > ddx && onCarry) { s.mode = 'carry'; onCarry('start', e.clientX, e.clientY); return; }
      if (ddx > 6) s.mode = 'move'; else return;
    }
    if (Math.abs(e.clientX - s.anchorX) > s.dead) s.moved = true;
    void prev;
    // A press inside the selection that goes clearly down (towards the slots) carries the selection instead of moving it.
    const dy = e.clientY - s.anchorY, dx = e.clientX - s.anchorX;
    if (s.mode === 'move' && onCarry && s.pressDraft && Math.abs(dy) > 36 && Math.abs(dy) > 1.5 * Math.abs(dx)) {
      onDraft(s.pressDraft); s.mode = 'carry'; s.moved = true; onCarry('start', e.clientX, e.clientY); return;
    }
    const t = Math.max(0, Math.min(duration, px2t(e.clientX))); const d = latest.current.draft;
    // A new selection only once the finger has clearly travelled: until then the old selection stays untouched.
    if (s.mode === 'create' && !s.armed && Math.abs(e.clientX - s.anchorX) > s.dead) s.armed = true;
    if (s.mode === 'create' && s.armed) setDraft({ start: Math.min(s.anchor, t), end: Math.max(s.anchor, t) }, t >= s.anchor ? 'end' : 'start');
    else if ((s.mode === 'start' || s.mode === 'end') && d && s.moved) {
      const te = Math.max(0, Math.min(duration, t - s.edgeOffset));
      if (s.mode === 'start') setDraft({ start: te, end: d.end }, 'start'); else setDraft({ start: d.start, end: te }, 'end');
    }
    else if (s.mode === 'move' && d && s.moved) { const len = d.end - d.start; const a = Math.max(0, Math.min(duration - len, t - s.grabDx)); onDraft({ start: a, end: a + len }); }
  };
  const up = (e: PointerEvent) => {
    const s = st.current; s.pointers.delete(e.pointerId);
    if (s.pointers.size === 0) holdSelection(false);
    if (s.mode === 'carry') { s.mode = 'none'; onCarry?.('end', e.clientX, e.clientY); return; }
    if (s.pointers.size === 0) {
      // A tap is a press that did not drag, on empty waveform or inside a selection (not on a handle).
      if (s.mode !== 'pinch' && s.mode !== 'label' && !s.moved) {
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
    const d = latest.current.draft;
    if (!d) {
      // No selection yet: Enter or Space starts one (5 s from the playhead, or from the left edge of the view), so the keyboard can do what a drag does.
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const { playhead: ph, view: v } = latest.current;
        const from = ph >= v.start && ph < v.end ? ph : v.start;
        onDraft(clampRegion({ start: from, end: from + 5 }, duration, 'end'));
      }
      return;
    }
    const step = e.shiftKey ? 1 : 0.1; const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return; e.preventDefault();
    if (e.altKey) setDraft({ start: d.start, end: d.end + dir * step }, 'end'); else onDraft(shiftRegion(d, dir * step, duration));
  };

  return (
    <div class="wave-wrap">
    {showLayers && (
      <div class="seg wave-layers" role="group" aria-label={t('Chart shows')} ref={layerBar}>
        {LAYERS.map((l) => <button key={l} type="button" aria-pressed={layers === l} onClick={() => setLayers(l)}>{LAYER_LABEL[l]}</button>)}
      </div>
    )}
    <canvas
      ref={canvas} class="wave" tabIndex={0} role="application"
      aria-label={t('Waveform. Drag to select up to {n} seconds. Enter starts a selection at the playhead. Arrow keys move the selection, Alt plus arrows resize it. Ctrl plus scroll or pinch to zoom. Double-tap a selection to play it. Escape clears.', { n: MAX_ANALYSIS_SECONDS })}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyDown={key}
    />
    </div>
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
    if (!(w > 0 && h > 0)) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    g.fillStyle = pal().bg; g.beginPath(); g.roundRect(0, 0, w, h, 6); g.fill();
    const x = (t: number) => (t / duration) * w;
    for (const [i, s] of latest.current.slots.entries()) { g.fillStyle = slotColor(i) + '59'; g.fillRect(x(s.start), 0, Math.max(2, x(s.end) - x(s.start)), h); }
    if (latest.current.draft) { g.fillStyle = pal().draft + '40'; g.fillRect(x(latest.current.draft.start), 0, Math.max(2, x(latest.current.draft.end) - x(latest.current.draft.start)), h); }
    // Same language as the main display: a smooth filled envelope with a soft violet-to-cyan wash.
    const env = new Path2D(), steps = Math.ceil(w / 2);
    const amp = (px: number) => { const i = Math.min(min.length - 1, Math.floor((px / w) * min.length)); return (Math.max(Math.abs(min[i]), Math.abs(max[i])) ** 0.72) * h * 0.46 + 0.6; };
    for (let k = 0; k <= steps; k++) { const px = Math.min(w, k * 2); k ? env.lineTo(px, h / 2 - amp(px)) : env.moveTo(px, h / 2 - amp(px)); }
    for (let k = steps; k >= 0; k--) { const px = Math.min(w, k * 2); env.lineTo(px, h / 2 + amp(px)); }
    env.closePath();
    const wash = g.createLinearGradient(0, 0, w, 0); wash.addColorStop(0, rgba(pal().low, 0.75)); wash.addColorStop(0.55, rgba(pal().mid, 0.6)); wash.addColorStop(1, rgba(pal().high, 0.55));
    g.fillStyle = wash; g.fill(env);
    const v = latest.current.view; g.strokeStyle = pal().ink; g.lineWidth = 1.5; g.fillStyle = rgba(pal().inkRgb, 0.08);
    g.beginPath(); g.roundRect(x(v.start) + 0.75, 0.75, Math.max(6, x(v.end) - x(v.start)) - 1.5, h - 1.5, 4); g.fill(); g.stroke();
  };
  useEffect(draw);
  useEffect(() => { const ro = new ResizeObserver(draw); ro.observe(ref.current!); return () => ro.disconnect(); }, []);
  const timeAt = (cx: number) => { const r = ref.current!.getBoundingClientRect(); return ((cx - r.left) / r.width) * duration; };
  const span = view.end - view.start;
  const moveTo = (cx: number) => { const c = timeAt(cx); onView(clampView({ start: c - span / 2, end: c + span / 2 }, duration)); };
  return (
    <canvas ref={ref} class="overview" role="slider" tabIndex={0} aria-label={t('Overview of the whole file. Drag, or use the arrow keys, to move the visible window.')}
      aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={Math.round(Math.max(0, duration - span))} aria-valuenow={Math.round(view.start)} aria-valuetext={t('Showing {from} to {to} seconds', { from: view.start.toFixed(1), to: view.end.toFixed(1) })}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
        if (dir) { e.preventDefault(); const dt = dir * span * (e.shiftKey ? 1 : 0.25); onView(clampView({ start: view.start + dt, end: view.end + dt }, duration)); }
        else if (e.key === 'Home') { e.preventDefault(); onView(clampView({ start: 0, end: span }, duration)); }
        else if (e.key === 'End') { e.preventDefault(); onView(clampView({ start: duration - span, end: duration }, duration)); }
      }}
      onPointerDown={(e) => { ref.current!.setPointerCapture(e.pointerId); drag.current = e.pointerId; moveTo(e.clientX); }}
      onPointerMove={(e) => { if (drag.current === e.pointerId) moveTo(e.clientX); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} />
  );
}
