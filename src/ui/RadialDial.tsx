/**
 * Moshly radial dial (the brand's floating action menu), for Preact.
 * Same as emptytown/moshly-modules modules/RadialDial/preact/RadialDial.tsx (keep them in step; the React version there is
 * the latest from Moshly Run): docked bottom-right, items fan out on one arc above the button and turn away from a close screen edge,
 * sticker buttons with a label under each, a disk behind the fan, and sub-menus (an item with `children` swaps the fan,
 * the button turns into "back"). Styles: .radialDial* in styles/skin.css. Preact 11 does not add 'px' to numbers in style objects: sizes are strings.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

export interface RadialDialItem {
  id: string;
  label: string;
  icon: ComponentChildren;
  /** Runs when the item is chosen. Not needed when the item has `children`. */
  onClick?: () => void;
  /** Sticker fill, e.g. 'var(--ring-lime)'. */
  color?: string;
  /** Opening this item swaps the fan for these options; the main button becomes "back". */
  children?: RadialDialItem[];
  /** Not in the user's plan: drawn greyed; onClick still runs (to explain it). */
  locked?: boolean;
}

const ORBIT_RADIUS = 100, MAX_ORBIT_RADIUS = 180, MAX_WRAP = Math.PI / 9, BOTTOM_CHROME = 80, ITEM_SPACING = 86, MAX_STEP = Math.PI / 3;
const LABELLED_HALF_HEIGHT = 58, DISK_MARGIN = 56, BUBBLE_HALF = 30, STAGGER_MS = 40;

/** Evenly spaced arc above the button, centred straight up when there is room, turned away from a close edge; the orbit grows until no bubble or label touches another. */
export function layoutArc(count: number, centreX: number, viewportWidth: number, roomBelow: number, reach: number, labelWidths: number[] = []) {
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const place = (radius: number) => {
    const rightLimit = Math.acos(clamp((viewportWidth - 8 - reach - centreX) / radius));
    let leftLimit = Math.acos(clamp(-(centreX - 8 - reach) / radius));
    const wrapLimit = Math.min(Math.PI + Math.asin(clamp((roomBelow - BOTTOM_CHROME - LABELLED_HALF_HEIGHT) / radius)), Math.PI + MAX_WRAP);
    if (centreX - 8 - reach >= radius) leftLimit = wrapLimit;
    const span = Math.min(leftLimit, wrapLimit) - rightLimit;
    let step = 2 * Math.asin(Math.min(1, ITEM_SPACING / (2 * radius)));
    if (count > 1) step = Math.min(Math.max(step, Math.min(span / (count - 1), MAX_STEP)), span / (count - 1));
    const half = (step * (count - 1)) / 2;
    let centre = Math.PI / 2;
    if (centre - half < rightLimit) centre = rightLimit + half;
    else if (centre + half > leftLimit) centre = leftLimit - half;
    return Array.from({ length: count }, (_, i) => { const a = centre + half - i * step; return { x: radius * Math.cos(a), y: -radius * Math.sin(a) }; });
  };
  const boxes = (pts: { x: number; y: number }[]) => pts.flatMap((p, i) => {
    const w = labelWidths[i] ?? 90;
    return [
      { l: p.x - BUBBLE_HALF, r: p.x + BUBBLE_HALF, t: p.y - BUBBLE_HALF, b: p.y + BUBBLE_HALF, owner: i },
      { l: p.x - w / 2, r: p.x + w / 2, t: p.y + BUBBLE_HALF + 4, b: p.y + LABELLED_HALF_HEIGHT, owner: i },
    ];
  });
  const clashes = (pts: { x: number; y: number }[]) => { const all = boxes(pts); return all.some((a, x) => all.some((c, y) => y > x && a.owner !== c.owner && a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b)); };
  let radius = ORBIT_RADIUS, positions = place(radius);
  while (count > 1 && clashes(positions) && radius < MAX_ORBIT_RADIUS) { radius = Math.min(radius + 4, MAX_ORBIT_RADIUS); positions = place(radius); }
  return { radius, positions };
}

export function RadialDial({ items, fabSize = 56, itemSize = 52, label = 'Actions' }: { items: RadialDialItem[]; fabSize?: number; itemSize?: number; label?: string }) {
  const [open, setOpen] = useState(false);
  const [positions, setPositions] = useState<{ x: number; y: number }[]>([]);
  const [orbit, setOrbit] = useState(ORBIT_RADIUS);
  const [parent, setParent] = useState<RadialDialItem | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const shown = parent?.children ?? items;

  const layoutFor = (list: RadialDialItem[]) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const widths = list.map((it) => (it.label.length + (it.children?.length ? 2 : 0)) * 10 + 30); // 11 px uppercase, tracked
    // keep the widest label on screen, not only the bubble
    const l = layoutArc(list.length, rect.left + rect.width / 2, window.innerWidth, window.innerHeight - (rect.top + rect.height / 2), Math.max(itemSize / 2 + 22, Math.max(...widths) / 2 + 8), widths);
    setPositions(l.positions); setOrbit(l.radius);
  };
  const close = () => { setOpen(false); setParent(null); };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const toggle = () => {
    if (open && parent) { setParent(null); layoutFor(items); return; }
    if (open) { close(); return; }
    layoutFor(items); setOpen(true);
  };
  const choose = (item: RadialDialItem) => {
    if (item.children?.length) { setParent(item); layoutFor(item.children); return; }
    close(); item.onClick?.();
  };

  const disk = (orbit + DISK_MARGIN) * 2, icon = Math.round(fabSize * 0.42);
  return (
    <div ref={ref} class="radialDial" data-open={open} style={{ width: `${fabSize}px`, height: `${fabSize}px` }}>
      <div class="radialDialBackdrop" aria-hidden="true" style={{ width: `${disk}px`, height: `${disk}px` }} />
      <div role="menu" aria-label={parent ? parent.label : label} hidden={!open}>
        {shown.map((item, i) => (
          <div key={`${parent?.id ?? ''}${item.id}`} class="radialDialSpot" style={{
            transform: open ? `translate(calc(-50% + ${positions[i]?.x ?? 0}px), calc(-50% + ${positions[i]?.y ?? 0}px)) scale(1)` : 'translate(-50%, -50%) scale(0.25)',
            transitionDelay: `${(open ? i : shown.length - 1 - i) * STAGGER_MS}ms`,
          }}>
            <button role="menuitem" class={`radialDialItem${item.locked ? ' locked' : ''}`} aria-disabled={item.locked || undefined} onClick={() => choose(item)} aria-label={item.children?.length ? `${item.label}: more options` : item.label}
              style={{ width: `${itemSize}px`, height: `${itemSize}px`, '--ring-fill': item.color || 'var(--ring-1)' }}>{item.icon}</button>
            <span class={`radialDialLabel${item.locked ? ' locked' : ''}`} aria-hidden="true" onClick={() => choose(item)}>{item.label}{item.children?.length ? ' ›' : ''}</span>
          </div>
        ))}
      </div>
      <button class="radialDialFab" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={open ? (parent ? `Back from ${parent.label}` : 'Close menu') : label} style={{ width: `${fabSize}px`, height: `${fabSize}px` }}>
        {open && parent
          ? <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="11 6 5 12 11 18" /></svg>
          : <span class="radialDialPlus"><svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg></span>}
      </button>
    </div>
  );
}

/** Small line icons for the dial (24 px grid, current colour). */
const I = (d: ComponentChildren) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>;
export const DialIcons = {
  analyse: I(<><path d="M3 12h3l3-8 4 16 3-8h5" /></>),
  play: I(<polygon points="7 4 20 12 7 20 7 4" />),
  stop: I(<rect x="6" y="6" width="12" height="12" rx="1" />),
  selection: I(<><path d="M4 12h16" /><path d="M8 6v12M16 6v12" /></>),
  slots: I(<><rect x="3" y="5" width="7" height="14" rx="2" /><rect x="14" y="5" width="7" height="14" rx="2" /></>),
  slot: I(<><rect x="5" y="4" width="14" height="16" rx="3" /><path d="M9 12h6" /></>),
  input: I(<><path d="M4 18V9M8 18V5M12 18v-7M16 18V8M20 18v-4" /></>),
  source: I(<><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 21h14" /></>),
  upload: I(<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M12 18v-6M9 15l3-3 3 3" /></>),
  mic: I(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>),
  reset: I(<><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></>),
  recover: I(<><path d="M12 7v5l3 2" /><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3 3v4h4" /></>),
  last: I(<><path d="M5 4h14v16H5z" /><path d="M9 9h6M9 13h6" /></>),
  history: I(<><path d="M4 6h16M4 12h16M4 18h10" /></>),
};
