/**
 * Skins of the Moshly family: Legacy Purple (the v2.5 look, default, dark) and Neo Brut (emptytown/moshly-design-tokens,
 * skins/tonic.css: <html class="skin-brutal" data-app="tonic">, plus theme-light), chosen with ?skin=neo.
 * Neo Brut mode: ?theme=light|dark when the hub passes it, otherwise the system appearance (and it follows changes).
 */
export function applySkin(doc: Document = document, win: Window = window): void {
  const html = doc.documentElement;
  html.dataset.app = 'tonic';
  if (new URLSearchParams(win.location.search).get('skin') !== 'neo') {
    html.classList.remove('skin-brutal', 'theme-light');
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0E0F14');
    win.dispatchEvent(new Event('moshly:skin'));
    return;
  }
  html.classList.add('skin-brutal');
  const asked = new URLSearchParams(win.location.search).get('theme');
  const media = win.matchMedia?.('(prefers-color-scheme: light)');
  const set = () => {
    const light = asked === 'light' || (asked !== 'dark' && !!media?.matches);
    html.classList.toggle('theme-light', light);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#FFF3DD' : '#181818');
    win.dispatchEvent(new Event('moshly:skin'));
  };
  set();
  if (!asked) media?.addEventListener?.('change', set);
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
