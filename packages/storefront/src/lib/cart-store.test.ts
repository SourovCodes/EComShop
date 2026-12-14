import { describe, expect, it } from 'vitest';
import type { StorefrontCart } from '@ecomshop/shared';
import {
  cartCount,
  estimateCart,
  parseCart,
  withAdded,
  withQuantity,
} from './cart-store';

describe('parseCart', () => {
  it('reads a stored cart and leaves out what is odd in it', () => {
    expect(
      parseCart(
        JSON.stringify([
          { sku: 'A-1', quantity: 2 },
          { sku: 'a-1', quantity: 9 },
          { sku: 'B', quantity: 0 },
          { sku: 'C', quantity: 1.5 },
          { sku: 'has space', quantity: 1 },
          'text',
          null,
          { sku: 'D', quantity: 3, extra: true },
        ]),
      ),
    ).toEqual([
      { sku: 'A-1', quantity: 2 },
      { sku: 'D', quantity: 3 },
    ]);
  });

  it('is empty for nothing, broken JSON or another shape', () => {
    for (const text of [null, '', '{', '{"sku":"A"}', '5']) {
      expect(parseCart(text)).toEqual([]);
    }
  });
});

describe('changing a cart', () => {
  const items = [{ sku: 'A-1', quantity: 2 }];

  it('adds to a line whatever the case, or a new line', () => {
    expect(withAdded(items, 'a-1', 3)).toEqual([{ sku: 'A-1', quantity: 5 }]);
    expect(withAdded(items, 'B', 1)).toEqual([
      ...items,
      { sku: 'B', quantity: 1 },
    ]);
    expect(withAdded(items, 'A-1', 20_000)[0].quantity).toBe(10_000);
  });

  it('sets a quantity, and takes the line out at 0', () => {
    expect(withQuantity(items, 'A-1', 7)).toEqual([
      { sku: 'A-1', quantity: 7 },
    ]);
    expect(withQuantity(items, 'A-1', 0)).toEqual([]);
  });

  it('counts the pieces', () => {
    expect(cartCount([...items, { sku: 'B', quantity: 3 }])).toBe(5);
  });
});

describe('estimateCart', () => {
  const line = (sku: string, price: number | null, quantity: number) =>
    ({
      product: { sku, price },
      quantity,
      minQuantity: null,
      quantityStep: null,
      total: price === null ? null : price * quantity,
      problem: price === null ? 'noPrice' : null,
    }) as unknown as StorefrontCart['lines'][number];
  const priced: StorefrontCart = {
    lines: [line('A-1', 700, 2), line('B-2', 350, 1)],
    removed: [],
    subtotal: 1750,
    shipping: 900,
    total: 2650,
    orderable: true,
  };
  const rule = { shippingFee: 900, freeShippingFrom: 5000 };

  it('does the sums again for the browser’s quantities', () => {
    const cart = estimateCart(
      priced,
      [
        { sku: 'a-1', quantity: 3 },
        { sku: 'B-2', quantity: 1 },
      ],
      rule,
    );
    expect(cart.lines.map((each) => each.total)).toEqual([2100, 350]);
    expect(cart).toMatchObject({ subtotal: 2450, shipping: 900, total: 3350 });
  });

  it('sends free from the shop’s amount, and nothing for an empty cart', () => {
    expect(
      estimateCart(priced, [{ sku: 'A-1', quantity: 8 }], rule),
    ).toMatchObject({ subtotal: 5600, shipping: 0, total: 5600 });
    expect(estimateCart(priced, [], rule)).toMatchObject({
      lines: [],
      shipping: 0,
      total: 0,
      orderable: false,
    });
  });

  it('leaves out what the last answer didn’t have, and lines with a problem from the sum', () => {
    const cart = estimateCart(
      { ...priced, lines: [line('A-1', 700, 1), line('C-3', null, 1)] },
      [
        { sku: 'A-1', quantity: 1 },
        { sku: 'C-3', quantity: 4 },
        { sku: 'NEW', quantity: 1 },
      ],
      rule,
    );
    expect(cart.lines).toHaveLength(2);
    expect(cart).toMatchObject({ subtotal: 700, orderable: false });
  });
});
