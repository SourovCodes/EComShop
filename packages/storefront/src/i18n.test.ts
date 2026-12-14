import { describe, expect, it } from 'vitest';
import { LOCALES, MESSAGES, negotiateLocale } from './i18n';
import { formatPrice } from './format';

describe('negotiateLocale', () => {
  it.each([
    [null, 'de'],
    ['', 'de'],
    ['fr-CH,fr;q=0.9,en;q=0.8', 'fr'],
    ['es,it;q=0.5', 'it'],
    ['en;q=0.2,fr;q=0.8', 'fr'],
    ['ja, zh', 'de'],
    ['fr;q=0, en', 'en'],
    ['*', 'de'],
  ])('picks %j → %s', (header, locale) => {
    expect(negotiateLocale(header)).toBe(locale);
  });
});

describe('MESSAGES', () => {
  it('has every text in every language', () => {
    const keys = Object.keys(MESSAGES.de).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(MESSAGES[locale]).sort()).toEqual(keys);
    }
  });
});

describe('formatPrice', () => {
  it('shows rappen as CHF in Swiss formatting', () => {
    expect(formatPrice(2990, 'de')).toMatch(/^CHF\s29\.90$/);
    expect(formatPrice(123456, 'de')).toMatch(/^CHF\s1['’]234\.56$/);
    expect(formatPrice(2990, 'fr')).toMatch(/29\.90\sCHF|CHF\s29\.90/);
  });
});
