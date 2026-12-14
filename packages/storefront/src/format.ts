import { LOCALE_TAGS, type Locale } from './i18n';

/** "CHF 29.90" (or "29,90 CHF" in French), from rappen. */
export function formatPrice(rappen: number, locale: Locale): string {
  return new Intl.NumberFormat(LOCALE_TAGS[locale], {
    style: 'currency',
    currency: 'CHF',
  }).format(rappen / 100);
}
