import { SHOP_TYPES, type ShopType } from '@ecomshop/shared/constants';

/** Whether shops of one type can sell a product, and if not, the first reason. */
export type SellState = 'buyable' | 'inactive' | 'no-price' | 'out-of-stock';

export const SELL_STATE_LABELS: Record<SellState, string> = {
  buyable: 'Can be bought',
  inactive: 'Inactive',
  'no-price': 'No price',
  'out-of-stock': 'Out of stock',
};

/**
 * What a shop of each type does with the product as the form stands: it
 * sells when the product is active, has that type's price and is in stock.
 * A stock being typed (NaN) counts as none.
 */
export function sellStates(values: {
  active: boolean;
  prices: Record<ShopType, number | null>;
  stock: number;
}): Record<ShopType, SellState> {
  const states = {} as Record<ShopType, SellState>;
  for (const type of SHOP_TYPES) {
    states[type] = !values.active
      ? 'inactive'
      : values.prices[type] === null
        ? 'no-price'
        : values.stock > 0
          ? 'buyable'
          : 'out-of-stock';
  }
  return states;
}

/** How many shops can sell it, of how many, given each type's shop count. */
export function buyableShops(
  states: Record<ShopType, SellState>,
  counts: Record<ShopType, number>,
): { buyable: number; total: number } {
  let buyable = 0;
  let total = 0;
  for (const type of SHOP_TYPES) {
    total += counts[type];
    if (states[type] === 'buyable') buyable += counts[type];
  }
  return { buyable, total };
}
