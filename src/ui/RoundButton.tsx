import type { ComponentChildren } from 'preact';

/** A round action with its label under it (the Legacy Purple look of the slot and wave actions). Tone picks the disc colour. */
export type Tone = 'surface' | 'accent' | 'magenta' | 'red' | 'amber';
export function RoundButton({ icon, label, tone = 'surface', onClick, disabled, ariaLabel, class: cls = '' }: {
  icon: ComponentChildren; label: string; tone?: Tone; onClick?: () => void; disabled?: boolean; ariaLabel?: string; class?: string;
}) {
  return (
    <button type="button" class={`rbtn ${cls}`} data-tone={tone} onClick={onClick} disabled={disabled} aria-label={ariaLabel ?? label}>
      <span class="rb-disc" aria-hidden="true">{icon}</span>
      <span class="rb-label" aria-hidden="true">{label}</span>
    </button>
  );
}

const I = (d: ComponentChildren, size = 20) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>;
export const Icons = {
  analyse: I(<><path d="M3 12h3l3-8 4 16 3-8h5" /></>, 24),
  mic: I(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>, 24),
  newFile: I(<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M12 12v6M9 15h6" /></>),
  update: I(<><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></>),
  trash: I(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></>),
  share: I(<><path d="M12 15V3M8 7l4-4 4 4" /><path d="M6 11H5v10h14V11h-1" /></>),
  minus: I(<path d="M5 12h14" />),
  plus: I(<path d="M12 5v14M5 12h14" />),
  fit: I(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />),
  playFill: <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>,
  stopFill: <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>,
};
