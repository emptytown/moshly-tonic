import { SheetClose } from './SheetClose';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Scan } from '../state/history';

/** Older scans kept on this device: tap one to bring it back (audio too, while the browser keeps it). */
export function HistorySheet({ scans, audioKept, onPick, onClose }: { scans: Scan[]; audioKept: Set<string>; onPick(s: Scan): void; onClose(): void }) {
  const sheet = useRef<HTMLDivElement>(null);
  // layout effect: Escape works from the first frame the sheet is on screen
  useLayoutEffect(() => {
    const back = document.activeElement as HTMLElement | null; sheet.current?.focus();
    const html = document.documentElement, was = html.style.overflow; html.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); html.style.overflow = was; back?.focus?.(); };
  }, []);
  const when = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div class="report-sheet" role="dialog" aria-modal="true" aria-label="Earlier scans" tabIndex={-1} ref={sheet}>
      <div class="report-top"><h2>Earlier scans</h2>
        <p class="muted">Kept on this device only. The audio of the newest scans is kept too, while your browser allows it.</p></div>
      <div class="report-body">
        {scans.length === 0 && <p class="muted">No earlier scans.</p>}
        {scans.map((s) => {
          const last = s.entries[s.entries.length - 1];
          return (
            <button class="history-row" key={s.id} onClick={() => onPick(s)}>
              <b>{s.fileName}</b>
              <span class="muted">{when(s.at)} · {s.entries.length} result{s.entries.length === 1 ? '' : 's'}{last ? ` · ${last.result.key.candidates[0].key}` : ''}</span>
              <small class={audioKept.has(s.id) ? 'kept' : ''}>{audioKept.has(s.id) ? 'audio kept' : 'results only'}</small>
            </button>
          );
        })}
      </div>
      <SheetClose onClose={onClose} label="Close" />
    </div>
  );
}
