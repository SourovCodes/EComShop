import { describe, expect, it } from 'vitest';
import { buyableShops, sellStates } from './sell-state';

const priced = { b2c: 1000, b2b: 800, edu: 700 };

describe('sellStates', () => {
  it('sells where active, priced and in stock', () => {
    expect(sellStates({ active: true, prices: priced, stock: 3 })).toEqual({
      b2c: 'buyable',
      b2b: 'buyable',
      edu: 'buyable',
    });
  });

  it('gives inactive first, then a missing price, then the stock', () => {
    expect(
      sellStates({
        active: false,
        prices: { ...priced, b2b: null },
        stock: 0,
      }).b2b,
    ).toBe('inactive');
    const states = sellStates({
      active: true,
      prices: { ...priced, b2b: null },
      stock: 0,
    });
    expect(states).toEqual({
      b2c: 'out-of-stock',
      b2b: 'no-price',
      edu: 'out-of-stock',
    });
  });

  it('takes a stock being typed (NaN) as none', () => {
    expect(
      sellStates({ active: true, prices: priced, stock: Number.NaN }).b2c,
    ).toBe('out-of-stock');
  });
});

describe('buyableShops', () => {
  it('counts the shops of each type that sell it', () => {
    const states = sellStates({
      active: true,
      prices: { ...priced, edu: null },
      stock: 5,
    });
    expect(buyableShops(states, { b2c: 8, b2b: 1, edu: 1 })).toEqual({
      buyable: 9,
      total: 10,
    });
  });
});
