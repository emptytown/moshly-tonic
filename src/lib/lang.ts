import { langLocale, moshlyLang } from '@emptytown/moshly-lang';
import { PT } from './pt';

/**
 * The language of the interface, chosen in Moshly and read once, as Tonic opens. Texts are written in English where they
 * are used, as t('Slot {n}', { n }), and their Portuguese is in pt.ts under the same English (`pnpm check:lang`).
 * What the engine returns stays in English in the results that are saved and exported: see engineText.ts.
 */
export const lang = moshlyLang();
export const locale = langLocale(lang);
const texts: Record<string, string> = lang === 'pt' ? PT : {};

export const t = (english: string, values: Record<string, string | number> = {}): string =>
  (texts[english] ?? english).replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
