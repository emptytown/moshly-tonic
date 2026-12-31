import { Icons } from './RoundButton';
import { SheetClose } from './SheetClose';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Scan } from '../state/history';
import { engineText } from '../lib/engineText';
import { locale, t } from '../lib/lang';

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
  const when = (t: number) => new Date(t).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div class="report-sheet" role="dialog" aria-modal="true" aria-label={t('Earlier scans')} tabIndex={-1} ref={sheet}>
      <div class="report-top"><h2>{t('Earlier scans')}</h2>
        <p class="muted">{t('Kept on this device only. The audio of the newest scans is kept too, while your browser allows it.')}</p></div>
      <div class="report-body">
        {store === 'loading' && <p class="muted" role="status">{t('Reading the scans on this device…')}</p>}
        {store === 'blocked' && <p class="muted">{t('This browser does not let Tonic keep scans here. A private tab, or blocked site data, does this.')}</p>}
        {store === 'ready' && scans.length === 0 && <div class="history-empty">
          <b>{t('No scans are stored here yet.')}</b>
          <p class="muted">{t('A recording is stored as soon as you stop it, and a file once it has been analysed. Each browser keeps its own, and so does Tonic on the home screen, so open Tonic the way you did when you recorded.')}</p>
          <p class="muted">{t('You are at')} <b>{location.host}</b>.</p>
        </div>}
        {scans.map((s) => {
          const last = s.entries[s.entries.length - 1], audio = audioKept.get(s.id);
          const about = <>
            <b>{s.fileName}</b>
            <span class="muted">{when(s.at)} · {s.entries.length ? s.entries.length === 1 ? t('1 result') : t('{n} results', { n: s.entries.length }) : t('not analysed yet')}{last ? ` · ${engineText(last.result.key.candidates[0].key)}` : ''}</span>
            <small class={audio ? 'kept' : ''}>{audio ? t('audio kept') : t('results only')}{s.id === openId ? ` · ${t('open now')}` : ''}</small>
          </>;
          return (
            <div class="history-item" key={s.id}>
              <button class="history-row" onClick={() => onPick(s)}>{about}</button>
              {audio && <button class="btn history-share" onClick={() => onShare(audio, s.fileName)} aria-label={t('Share recording {name}', { name: s.fileName })}>{Icons.share}<span>{t('Share recording')}</span></button>}
            </div>
          );
        })}
      </div>
      <SheetClose onClose={onClose} label={t('Close')} />
    </div>
  );
}
