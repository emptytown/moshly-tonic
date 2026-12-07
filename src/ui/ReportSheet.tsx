import { SheetClose } from './SheetClose';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { AnalysisResult } from '@emptytown/mcore/music';
import type { Region, Slot } from '../state/slots';
import { Explorer } from './Explorer';
import { Results } from './Results';

interface Entry { label: string; region: Region; result: AnalysisResult }

/**
 * The report: the findings of the latest scan, full screen, with every slot on top to jump between them.
 * A slot that has no result yet is analysed when its chip is tapped. Opened from the radial dial.
 */
export function ReportSheet({ entries, slots, tab, setTab, busy, analyse, complex, onClose, notice }: {
  entries: Entry[];
  slots: Slot[];
  tab: number;
  setTab(i: number): void;
  busy: { label: string; text: string; percent: number } | null;
  analyse(r: Region, label: string): Promise<boolean>;
  complex: boolean;
  onClose(): void;
  /** A line above the results (e.g. the browser removed this scan's audio). */
  notice?: string | null;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  // layout effect: Escape works from the first frame the sheet is on screen
  useLayoutEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    sheet.current?.focus();
    const html = document.documentElement, was = html.style.overflow;
    html.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); html.style.overflow = was; back?.focus?.(); };
  }, []);

  // One chip per slot (in slot order), then the other results (Selection, Whole file).
  const chips = [
    ...slots.map((s, i) => ({ key: s.id, label: s.name, color: `var(--tonic-slot-${(i % 4) + 1})`, region: s as Region })),
    ...entries.filter((e) => !slots.some((s) => s.name === e.label)).map((e) => ({ key: e.label, label: e.label, color: '', region: e.region })),
  ];
  const current = entries[tab];
  const pick = (c: (typeof chips)[number]) => {
    const i = entries.findIndex((e) => e.label === c.label);
    if (i >= 0) setTab(i);
    else void analyse(c.region, c.label);
  };

  return (
    <div class="report-sheet" role="dialog" aria-modal="true" aria-label="Report" tabIndex={-1} ref={sheet}>
      <div class="report-top">
        <h2>Report</h2>
        <div class="report-chips" role="tablist" aria-label="Slots">
          {chips.map((c) => {
            const has = entries.some((e) => e.label === c.label), on = current?.label === c.label, running = busy?.label === c.label;
            return (
              <button key={c.key} role="tab" aria-selected={on} class={`report-chip${on ? ' on' : ''}`} onClick={() => pick(c)} disabled={!!busy && !running}>
                {c.color && <i class="dot" style={{ background: c.color }} />}
                <b>{c.label}</b>
                <small>{running ? `${busy!.percent}%` : has ? '✓' : 'not analysed'}</small>
              </button>
            );
          })}
        </div>
        {busy && <div class="muted report-busy" role="status" aria-live="polite">{busy.label}: {busy.text}…</div>}
      </div>
      <div class="report-body">
        {notice && <p class="notice" role="status">{notice}</p>}
        {current
          ? <><Results label={current.label} r={current.result} />{complex && <Explorer r={current.result} />}</>
          : <p class="muted">Nothing analysed yet. Pick a slot above.</p>}
      </div>
      <SheetClose onClose={onClose} label="Close the report" />
    </div>
  );
}
