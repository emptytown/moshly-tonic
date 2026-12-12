import { onReturn, sharedFamily, sharedMode, type Family, type Mode } from './moshlySkins';

/**
 * Skins of the Moshly family: Neo Brut (emptytown/moshly-design-tokens, skins/tonic.css:
 * <html class="skin-brutal" data-app="tonic">, plus theme-light) and Legacy Purple (the v2.5 look, dark).
 * Tonic follows the user's choice from the hub and the other apps (MoshlySkins: cookies moshly_skin / moshly_theme
 * on .moshly.io). Without a cookie: ?skin= / ?theme= from the launch URL, then Neo Brut (the family default) in the
 * system appearance. Re-checked when the user comes back to the tab, so a change made in the hub shows up here.
 */
export function pickSkin(search: string, family: Family | null, mode: Mode | null, systemLight: boolean): { skin: Family; light: boolean } {
  const q = new URLSearchParams(search);
  const askedSkin = q.get('skin'), askedTheme = q.get('theme');
  const skin: Family = family ?? (askedSkin === 'legacy' ? 'legacy' : 'neo');
  const light = mode ? mode === 'light' : askedTheme === 'light' || askedTheme === 'dark' ? askedTheme === 'light' : systemLight;
  return { skin, light };
}

let watching = false;

export function applySkin(doc: Document = document, win: Window = window): void {
  const html = doc.documentElement;
  html.dataset.app = 'tonic';
  const media = win.matchMedia?.('(prefers-color-scheme: light)');
  const set = () => {
    const { skin, light } = pickSkin(win.location.search, sharedFamily()?.value ?? null, sharedMode()?.value ?? null, !!media?.matches);
    const neo = skin === 'neo';
    html.classList.toggle('skin-brutal', neo);
    html.classList.toggle('theme-light', neo && light);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', !neo ? '#0E0F14' : light ? '#FFF3DD' : '#181818');
    win.dispatchEvent(new Event('moshly:skin'));
  };
  set();
  if (watching) return;
  watching = true;
  media?.addEventListener?.('change', set);
  onReturn(set);
}

/** A colour from the skin, as written in the stylesheet (hex expected for canvas use), or the fallback. */
export function skinColor(name: string, fallback: string, el: Element = document.documentElement): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

/** "#rrggbb" or "#rgb" -> [r, g, b]; anything else -> the fallback. */
export function rgbOf(hex: string, fallback: [number, number, number] = [255, 255, 255]): [number, number, number] {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return fallback;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Any "#rgb" / "#rrggbb" as "#rrggbb" (build tools shorten hex; canvas code appends a 2-digit alpha), else the fallback. */
export function hex6(v: string, fallback: string): string {
  const m = v.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  return '#' + (m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1]).toLowerCase();
}
