/** The way back out of a full-screen sheet: where the radial dial's button sits (bottom right), an × on the palette's red. */
export function SheetClose({ onClose, label }: { onClose(): void; label: string }) {
  return (
    <button class="sheet-close" onClick={onClose} aria-label={label}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}
