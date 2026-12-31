import { useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../lib/lang';

export type PaidFeature = 'input' | 'complex';
const WHAT: Record<PaidFeature, { name: string; does: string }> = {
  input: { name: t('Input'), does: t('Live peak, tuner and RTA from your microphone.') },
  complex: { name: t('Complicated'), does: t('The spectrum behind the waveform, 4 selections and the Explorer.') },
};

/** A paid feature tapped on a plan that does not have it: what it is, and where to get it. */
export function PaidPopup({ feature, plansUrl, linkTarget, signInUrl, onClose }: { feature: PaidFeature; plansUrl: string; linkTarget: string; /** Outside Moshly: where a paid user opens Tonic signed in. */ signInUrl?: string; onClose(): void }) {
  const ok = useRef<HTMLButtonElement>(null);
  // layout effect: Escape works from the first frame the sheet is on screen
  useLayoutEffect(() => {
    const back = document.activeElement as HTMLElement | null; ok.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); back?.focus?.(); };
  }, []);
  const w = WHAT[feature];
  return (
    <div class="paid-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="paid-popup" role="alertdialog" aria-modal="true" aria-labelledby="paid-title" aria-describedby="paid-text">
        <small>{w.name.toUpperCase()}</small>
        <h3 id="paid-title">{t('A bonus for Moshly members')}</h3>
        <p id="paid-text">{w.does} {t('Tonic is free; on any paid Moshly plan it comes with this too, in the same free slot.')}</p>
        <div class="paid-actions">
          <a class="btn primary" href={plansUrl} target={linkTarget} rel="noopener">{t('See plans')}</a>
          <button class="btn" ref={ok} onClick={onClose}>OK</button>
        </div>
        {signInUrl && <p class="paid-signin">{t('Already on a paid plan?')} <a href={signInUrl}>{t('Open Tonic in Moshly')}</a></p>}
      </div>
    </div>
  );
}
