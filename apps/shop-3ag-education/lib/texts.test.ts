import { LANGUAGES } from '@ecomshop/storefront/lib/i18n';
import { describe, expect, it } from 'vitest';
import { shopTexts } from './texts';

describe('shopTexts', () => {
  it('has every text in every language', () => {
    const keys = Object.keys(shopTexts('de')).toSorted();
    for (const language of LANGUAGES) {
      const t = shopTexts(language);
      expect(Object.keys(t).toSorted()).toEqual(keys);
      for (const [key, value] of Object.entries(t)) {
        // German pages need no note that their texts are German.
        if (key === 'germanOnly' && language === 'de') continue;
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it('uses German for an unknown language', () => {
    expect(shopTexts('xx')).toBe(shopTexts('de'));
  });
});
