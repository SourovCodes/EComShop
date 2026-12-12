import type { Language } from './i18n';

const formats = new Map<Language, Intl.NumberFormat>();

/** 1290 rappen as the language writes it in Switzerland: "CHF 12.90". */
export function formatPrice(rappen: number, language: Language): string {
  let format = formats.get(language);
  if (!format) {
    format = new Intl.NumberFormat(`${language}-CH`, {
      style: 'currency',
      currency: 'CHF',
    });
    formats.set(language, format);
  }
  return format.format(rappen / 100);
}
