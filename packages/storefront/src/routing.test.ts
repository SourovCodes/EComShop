import { describe, expect, it } from 'vitest';
import { localeRedirect } from './locale-proxy';
import { parsePage } from './paging';

describe('localeRedirect', () => {
  it.each([
    // [path, query, Accept-Language, where it goes]
    ['/de', '', null, null],
    ['/fr/products/1', '?page=2', null, null],
    ['/', '', 'fr-CH,fr;q=0.9', '/fr'],
    ['/', '', null, '/de'],
    ['/products/1', '?page=2', 'it', '/it/products/1?page=2'],
    ['/DE', '', null, '/de'],
    ['/Fr/products/1', '', null, '/fr/products/1'],
    ['/de/products/1', '?lang=fr', null, '/fr/products/1'],
    ['/de', '?page=3&lang=en', null, '/en?page=3'],
    ['/de', '?lang=xx', null, '/de'],
    ['/products/1', '?lang=it', 'fr', '/it/products/1'],
  ])('%s%s (%s) → %s', (path, query, acceptLanguage, target) => {
    expect(localeRedirect(path, query, acceptLanguage)).toBe(target);
  });
});

describe('parsePage', () => {
  it('reads a whole page number, 1 when absent', () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage('1')).toBe(1);
    expect(parsePage('42')).toBe(42);
    expect(parsePage('10000')).toBe(10_000);
  });

  it.each(['0', '-2', '1.5', '01', 'Infinity', '1e3', 'abc', '', '10001'])(
    'refuses %j',
    (value) => {
      expect(parsePage(value)).toBeNull();
    },
  );

  it('refuses the parameter given twice', () => {
    expect(parsePage(['1', '2'])).toBeNull();
  });
});
