import { describe, expect, it } from 'vitest';
import { cartCount, parseCart, withAdded, withQuantity } from './cart-store';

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
