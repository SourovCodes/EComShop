import { describe, expect, it } from 'vitest';
import { LANGUAGES, preferredLanguage, texts } from './i18n';

describe('preferredLanguage', () => {
  it('takes the first of our languages the browser prefers', () => {
    expect(preferredLanguage('fr-CH,fr;q=0.9,en;q=0.8')).toBe('fr');
    expect(preferredLanguage('it')).toBe('it');
    expect(preferredLanguage('EN-us')).toBe('en');
  });

  it('goes by weight, not by place', () => {
    expect(preferredLanguage('es,it;q=0.5,en;q=0.7')).toBe('en');
    expect(preferredLanguage('de;q=0.1, fr;q=0.2')).toBe('fr');
    // The same weight: the one named first.
    expect(preferredLanguage('pt, it, de')).toBe('it');
  });

  it('skips languages the browser refuses', () => {
    expect(preferredLanguage('fr;q=0, de;q=0.3')).toBe('de');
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
        expect(typeof value === 'function' || value.length > 0).toBe(true);
      }
    }
  });

  it('uses the default language for an unknown one', () => {
    expect(texts('xx')).toBe(texts('de'));
  });
});
