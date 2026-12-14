import { describe, expect, it } from 'vitest';
import { LANGUAGES, preferredLanguage, texts } from './i18n';

describe('preferredLanguage', () => {
  it('takes the first of our languages the browser prefers', () => {
    expect(preferredLanguage('fr-CH,fr;q=0.9,de;q=0.8')).toBe('de');
    expect(preferredLanguage('DE-ch')).toBe('de');
  });

  it('skips languages the browser refuses', () => {
    expect(preferredLanguage('de;q=0, fr;q=0.3')).toBeNull();
  });

  it('answers null when none of ours is asked for', () => {
    expect(preferredLanguage('es-ES,pt;q=0.8')).toBeNull();
    expect(preferredLanguage('*')).toBeNull();
    expect(preferredLanguage('')).toBeNull();
    expect(preferredLanguage(null)).toBeNull();
    expect(preferredLanguage(';;,q=,=')).toBeNull();
  });
});

describe('texts', () => {
  it('has every text in every language', () => {
    const keys = Object.keys(texts('de')).toSorted();
    for (const language of LANGUAGES) {
      const t = texts(language);
      expect(Object.keys(t).toSorted()).toEqual(keys);
      for (const value of Object.values(t)) {
        // A group of texts (account) is checked text by text.
        const group = typeof value === 'object' ? Object.values(value) : [];
        expect(
          typeof value === 'function' ||
            (typeof value === 'string' ? value.length > 0 : group.length > 0),
        ).toBe(true);
        for (const text of group) expect(text.length).toBeGreaterThan(0);
      }
      expect(Object.keys(t.account).toSorted()).toEqual(
        Object.keys(texts('de').account).toSorted(),
      );
    }
  });

  it('uses the default language for an unknown one', () => {
    expect(texts('xx')).toBe(texts('de'));
  });
});
