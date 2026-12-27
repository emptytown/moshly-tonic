import { Icons } from './RoundButton';
import { SheetClose } from './SheetClose';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Scan } from '../state/history';

/**
 * Older scans kept on this device: tap one to bring it back (audio too, while the browser keeps it), or share its audio.
 * Without `onPick` (Simplified, where recovering is not offered) it only lists the recordings that can be shared.
 */
export function HistorySheet({ scans, audioKept, onPick, onShare, onClose }: { scans: Scan[]; audioKept: Map<string, Blob>; onPick?(s: Scan): void; onShare(audio: Blob, name: string): void; onClose(): void }) {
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
  const title = onPick ? 'Earlier scans' : 'Your recordings';
  const listed = onPick ? scans : scans.filter((s) => audioKept.has(s.id));
  return (
    <div class="report-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={sheet}>
      <div class="report-top"><h2>{title}</h2>
        <p class="muted">Kept on this device only. The audio of the newest scans is kept too, while your browser allows it.</p></div>
      <div class="report-body">
        {listed.length === 0 && <p class="muted">No earlier scans.</p>}
        {listed.map((s) => {
          const last = s.entries[s.entries.length - 1], audio = audioKept.get(s.id);
          const about = <>
            <b>{s.fileName}</b>
            <span class="muted">{when(s.at)} · {s.entries.length} result{s.entries.length === 1 ? '' : 's'}{last ? ` · ${last.result.key.candidates[0].key}` : ''}</span>
            <small class={audio ? 'kept' : ''}>{audio ? 'audio kept' : 'results only'}</small>
          </>;
          return (
            <div class="history-item" key={s.id}>
              {onPick ? <button class="history-row" onClick={() => onPick(s)}>{about}</button> : <div class="history-row">{about}</div>}
              {audio && <button class="btn history-share" onClick={() => onShare(audio, s.fileName)} aria-label={`Share recording ${s.fileName}`}>{Icons.share}<span>Share recording</span></button>}
            </div>
          );
        })}
      </div>
      <SheetClose onClose={onClose} label="Close" />
    </div>
  );
}
