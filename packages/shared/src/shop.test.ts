import { describe, expect, it } from 'vitest';
import { PRICES_INCLUDE_VAT } from './constants.js';
import { shippingCost, shopInputSchema } from './shop.js';

const valid = {
  name: 'School Store',
  type: 'edu',
  domain: 'school.example.ch',
  kontorShopId: null,
  key: null,
  paymentMethods: ['stripe', 'invoice'],
  email: null,
  shippingFee: null,
  freeShippingFrom: null,
};

describe('shopInputSchema', () => {
  it('accepts a valid shop', () => {
    expect(shopInputSchema.parse(valid)).toEqual(valid);
  });

  it('takes a short name, lower case, or none', () => {
    const key = (value: unknown) =>
      shopInputSchema.safeParse({ ...valid, key: value });
    expect(key(' 3AG-Education ').data?.key).toBe('3ag-education');
    for (const none of ['', '  ', null]) expect(key(none).data?.key).toBeNull();
    // Left out: refused, never read as "no short name".
    const { key: _, ...without } = valid;
    expect(shopInputSchema.safeParse(without).success).toBe(false);
    for (const bad of [
      '3ag education',
      '-3ag',
      '3ag--edu',
      'büro',
      'a'.repeat(51),
    ]) {
      expect(key(bad).success).toBe(false);
    }
  });

  it('leaves out what it does not know (an older admin still sends header and footer)', () => {
    expect(
      shopInputSchema.parse({ ...valid, headerVariant: 'default' }),
    ).toEqual({ ...valid, key: null });
  });

  it.each(['', '   ', null])('takes %j as no domain', (domain) => {
    expect(shopInputSchema.parse({ ...valid, domain }).domain).toBeNull();
  });

  it('still needs the domain key (saving replaces every field)', () => {
    const { domain: _left, ...rest } = valid;
    expect(shopInputSchema.safeParse(rest).success).toBe(false);
  });

  it.each(['', '   ', null])('takes %j as no Kontor shop id', (id) => {
    expect(
      shopInputSchema.parse({ ...valid, kontorShopId: id }).kontorShopId,
    ).toBeNull();
  });

  it('keeps any Kontor shop id as text, trimmed', () => {
    for (const id of ['3ab38157-7269-427c-a9eb-905244c10aaf', 'a12']) {
      expect(
        shopInputSchema.parse({ ...valid, kontorShopId: ` ${id} ` })
          .kontorShopId,
      ).toBe(id);
    }
    expect(
      shopInputSchema.safeParse({ ...valid, kontorShopId: 'x'.repeat(101) })
        .success,
    ).toBe(false);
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
    'shop.example.ch:3000',
    'münchen.ch/path',
    'not a domain',
    'shop',
    'localhost',
    '192.168.1.1',
  ])('rejects the domain %j', (domain) => {
    expect(shopInputSchema.safeParse({ ...valid, domain }).success).toBe(false);
  });

  it.each([
    ['shop.example.ch.', 'shop.example.ch'],
    ['münchen.ch', 'xn--mnchen-3ya.ch'],
    ['Bücher-Shop.CH', 'xn--bcher-shop-9db.ch'],
    ['xn--mnchen-3ya.ch', 'xn--mnchen-3ya.ch'],
  ])('stores %j as %j', (input, stored) => {
    expect(shopInputSchema.parse({ ...valid, domain: input }).domain).toBe(
      stored,
    );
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
      shopInputSchema.safeParse({
        ...valid,
        paymentMethods: ['stripe', 'stripe'],
      }).success,
    ).toBe(false);
  });

  it('refuses payment methods other than Stripe and invoice', () => {
    for (const method of ['twint', 'card']) {
      expect(
        shopInputSchema.safeParse({ ...valid, paymentMethods: [method] })
          .success,
      ).toBe(false);
    }
  });
});

describe('PRICES_INCLUDE_VAT', () => {
  it('includes VAT for B2C and education, not B2B', () => {
    expect(PRICES_INCLUDE_VAT).toEqual({ b2c: true, b2b: false, edu: true });
  });
});

describe('shippingCost', () => {
  it('charges the fee below the free amount, nothing from it on', () => {
    const shop = { shippingFee: 900, freeShippingFrom: 10000 };
    expect(shippingCost(shop, 9999)).toBe(900);
    expect(shippingCost(shop, 10000)).toBe(0);
  });

  it('charges nothing without a fee, always without a free amount', () => {
    expect(shippingCost({ shippingFee: null, freeShippingFrom: 100 }, 1)).toBe(
      0,
    );
    expect(
      shippingCost({ shippingFee: 900, freeShippingFrom: null }, 1_000_000),
    ).toBe(900);
  });
});
