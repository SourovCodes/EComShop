import { describe, expect, it } from 'vitest';
import {
  normalizeWordPressUrl,
  wordpressConnectionInputSchema,
} from './wordpress.js';

const key = `ck_${'a1'.repeat(20)}`;
const secret = `cs_${'b2'.repeat(20)}`;

describe('normalizeWordPressUrl', () => {
  it.each([
    ['https://shop.example.ch', 'https://shop.example.ch'],
    ['https://Shop.Example.ch/', 'https://shop.example.ch'],
    ['shop.example.ch', 'https://shop.example.ch'],
    ['  https://example.ch/shop//  ', 'https://example.ch/shop'],
    ['https://bücher.ch', 'https://xn--bcher-kva.ch'],
    ['http://shop.example.ch/', 'http://shop.example.ch'],
    ['HTTP://Shop.Example.ch/wp-admin/', 'http://shop.example.ch'],
    ['https://shop.example.ch/wp-admin/', 'https://shop.example.ch'],
    ['https://shop.example.ch/wp-admin/edit.php', 'https://shop.example.ch'],
    ['https://example.ch/shop/wp-json/wc/v3', 'https://example.ch/shop'],
    ['https://shop.example.ch/wp-login.php', 'https://shop.example.ch'],
  ])('keeps %j as %j', (input, expected) => {
    expect(normalizeWordPressUrl(input)).toBe(expected);
  });

  it.each([
    '',
    'ftp://shop.example.ch',
    'https://user:pw@shop.example.ch',
    'https://shop.example.ch/?a=1',
    'https://shop.example.ch/#top',
    'https://localhost',
    'http://user:pw@shop.example.ch',
    'not a url at all',
  ])('refuses %j', (input) => {
    expect(normalizeWordPressUrl(input)).toBeNull();
  });
});

describe('wordpressConnectionInputSchema', () => {
  it('accepts an address with a key pair, the address normalised', () => {
    expect(
      wordpressConnectionInputSchema.parse({
        url: 'shop.example.ch/',
        consumerKey: ` ${key} `,
        consumerSecret: secret,
      }),
    ).toEqual({
      url: 'https://shop.example.ch',
      consumerKey: key,
      consumerSecret: secret,
    });
  });

  it('takes empty keys (keeping the saved ones)', () => {
    expect(
      wordpressConnectionInputSchema.safeParse({
        url: 'https://shop.example.ch',
        consumerKey: '',
        consumerSecret: '',
      }).success,
    ).toBe(true);
  });

  it.each([
    { consumerKey: secret, consumerSecret: secret },
    { consumerKey: key, consumerSecret: key },
    { consumerKey: 'ck_short', consumerSecret: secret },
    { consumerKey: key.toUpperCase(), consumerSecret: secret },
  ])('refuses keys that aren’t WooCommerce’s: %j', (keys) => {
    expect(
      wordpressConnectionInputSchema.safeParse({
        url: 'https://shop.example.ch',
        ...keys,
      }).success,
    ).toBe(false);
  });

  it('takes an http address as well as https', () => {
    expect(
      wordpressConnectionInputSchema.parse({
        url: 'http://shop.example.ch/',
        consumerKey: key,
        consumerSecret: secret,
      }).url,
    ).toBe('http://shop.example.ch');
  });
});
