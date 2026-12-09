import { describe, expect, it } from 'vitest';
import { PRICES_INCLUDE_VAT, shopInputSchema } from './shop.js';

const valid = {
  name: 'School Store',
  type: 'edu',
  domain: 'school.example.ch',
  paymentMethods: ['card', 'twint', 'invoice'],
};

describe('shopInputSchema', () => {
  it('accepts a valid shop and fills in default header and footer', () => {
    expect(shopInputSchema.parse(valid)).toEqual({
      ...valid,
      headerVariant: 'default',
      footerVariant: 'default',
    });
  });

  it('trims and lower-cases the domain', () => {
    const shop = shopInputSchema.parse({
      ...valid,
      domain: ' Shop.Example.CH ',
    });
    expect(shop.domain).toBe('shop.example.ch');
  });

  it.each([
    'https://shop.example.ch',
    'shop.example.ch/path',
    'not a domain',
    '',
  ])('rejects the domain %j', (domain) => {
    expect(shopInputSchema.safeParse({ ...valid, domain }).success).toBe(false);
  });

  it('rejects an unknown shop type', () => {
    expect(
      shopInputSchema.safeParse({ ...valid, type: 'retail' }).success,
    ).toBe(false);
  });

  it('needs at least one payment method, each only once', () => {
    expect(
      shopInputSchema.safeParse({ ...valid, paymentMethods: [] }).success,
    ).toBe(false);
    expect(
      shopInputSchema.safeParse({ ...valid, paymentMethods: ['card', 'card'] })
        .success,
    ).toBe(false);
  });
});

describe('PRICES_INCLUDE_VAT', () => {
  it('includes VAT for B2C only', () => {
    expect(PRICES_INCLUDE_VAT).toEqual({ b2c: true, b2b: false, edu: false });
  });
});
