import { describe, expect, it } from 'vitest';
import { displayDomain } from './domain.js';
import { normalizeDomain } from './shop.js';

describe('displayDomain', () => {
  it.each([
    ['xn--mnchen-3ya.ch', 'münchen.ch'],
    ['xn--bcher-shop-9db.ch', 'bücher-shop.ch'],
    ['shop.xn--zrich-kva.ch', 'shop.zürich.ch'],
    [
      'xn--4gbrim.xn----ymcbaaajlc6dj7bxne2c.xn--wgbh1c',
      'موقع.وزارة-الاتصالات.مصر',
    ],
    ['shop.example.ch', 'shop.example.ch'],
  ])('shows %j as %j', (stored, shown) => {
    expect(displayDomain(stored)).toBe(shown);
  });

  it('leaves invalid punycode untouched', () => {
    expect(displayDomain('xn--!!!.ch')).toBe('xn--!!!.ch');
  });

  it.each(['münchen.ch', 'bücher-shop.ch', 'café.zürich.ch', 'straße.ch'])(
    'round-trips %j through normalizeDomain',
    (domain) => {
      expect(displayDomain(normalizeDomain(domain))).toBe(domain);
    },
  );
});
