import { Icons } from './RoundButton';
import { SheetClose } from './SheetClose';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Scan } from '../state/history';

/** Whether this browser let us read the scans it keeps. */
export type HistoryStore = 'loading' | 'ready' | 'blocked';

/**
 * Older scans kept on this device: tap one to bring it back (audio too, while the browser keeps it), or share its audio.
 * With nothing to list it says why, because the usual reason is that the scans are in another browser or at another address.
 */
export function HistorySheet({ scans, audioKept, openId, store, onPick, onShare, onClose }: { scans: Scan[]; audioKept: Map<string, Blob>; openId: string | null; store: HistoryStore; onPick(s: Scan): void; onShare(audio: Blob, name: string): void; onClose(): void }) {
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
        {store === 'loading' && <p class="muted" role="status">Reading the scans on this device…</p>}
        {store === 'blocked' && <p class="muted">This browser does not let Tonic keep scans here. A private tab, or blocked site data, does this.</p>}
        {store === 'ready' && scans.length === 0 && <div class="history-empty">
          <b>No scans are stored here yet.</b>
          <p class="muted">A recording is stored as soon as you stop it, and a file once it has been analysed. Each browser keeps its own, and so does Tonic on the home screen, so open Tonic the way you did when you recorded.</p>
          <p class="muted">You are at <b>{location.host}</b>.</p>
        </div>}
        {scans.map((s) => {
          const last = s.entries[s.entries.length - 1], audio = audioKept.get(s.id);
          const about = <>
            <b>{s.fileName}</b>
            <span class="muted">{when(s.at)} · {s.entries.length ? `${s.entries.length} result${s.entries.length === 1 ? '' : 's'}` : 'not analysed yet'}{last ? ` · ${last.result.key.candidates[0].key}` : ''}</span>
            <small class={audio ? 'kept' : ''}>{audio ? 'audio kept' : 'results only'}{s.id === openId ? ' · open now' : ''}</small>
          </>;
          return (
            <div class="history-item" key={s.id}>
              <button class="history-row" onClick={() => onPick(s)}>{about}</button>
              {audio && <button class="btn history-share" onClick={() => onShare(audio, s.fileName)} aria-label={`Share recording ${s.fileName}`}>{Icons.share}<span>Share recording</span></button>}
            </div>
          );
        })}
      </div>
      <SheetClose onClose={onClose} label="Close" />
    </div>
  );
}
