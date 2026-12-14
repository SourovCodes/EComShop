import {
  CART_LINES_MAX,
  CART_QUANTITY_MAX,
  type CartInputData,
} from '@ecomshop/shared';

// The visitor's cart: SKUs and quantities in the browser's localStorage,
// one per shop. Prices and names are asked from the API when shown
// (priceCart), so nothing here can go stale but the list itself.

export type CartItem = CartInputData['items'][number];

const EMPTY: CartItem[] = [];
const listeners = new Set<() => void>();
/** The last text read per key and what it parsed to: the same list back. */
const cache = new Map<string, { text: string | null; items: CartItem[] }>();

const storageKey = (shopId: string) => `cart:${shopId}`;

/** What a stored text holds; anything odd in it is left out. */
export function parseCart(text: string | null): CartItem[] {
  if (!text) return EMPTY;
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return EMPTY;
    const items: CartItem[] = [];
    for (const entry of value as unknown[]) {
      if (typeof entry !== 'object' || entry === null) continue;
      const { sku, quantity } = entry as Record<string, unknown>;
      if (
        typeof sku === 'string' &&
        /^[A-Za-z0-9_-]{1,64}$/.test(sku) &&
        typeof quantity === 'number' &&
        Number.isInteger(quantity) &&
        quantity >= 1 &&
        quantity <= CART_QUANTITY_MAX &&
        items.length < CART_LINES_MAX &&
        !items.some((item) => sameSku(item.sku, sku))
      ) {
        items.push({ sku, quantity });
      }
    }
    return items.length ? items : EMPTY;
  } catch {
    return EMPTY;
  }
}

const sameSku = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function readCart(shopId: string): CartItem[] {
  const key = storageKey(shopId);
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(key);
  } catch {
    // Storage switched off: an empty cart that can't be kept.
  }
  const known = cache.get(key);
  if (known && known.text === text) return known.items;
  const items = parseCart(text);
  cache.set(key, { text, items });
  return items;
}

/** On the server, and in the browser until it has read its storage. */
export function emptyCart(): CartItem[] {
  return EMPTY;
}

export function writeCart(shopId: string, items: CartItem[]): void {
  const key = storageKey(shopId);
  const text = items.length ? JSON.stringify(items) : null;
  try {
    if (text === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, text);
  } catch {
    // Kept for this page only.
  }
  cache.set(key, { text, items: items.length ? items : EMPTY });
  for (const listener of listeners) listener();
}

/** Tells `listener` when the cart changes, in this tab or another. */
export function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** The list with `quantity` more of a product (a new line if it has none). */
export function withAdded(
  items: CartItem[],
  sku: string,
  quantity: number,
): CartItem[] {
  if (items.some((item) => sameSku(item.sku, sku))) {
    return items.map((item) =>
      sameSku(item.sku, sku)
        ? {
            ...item,
            quantity: Math.min(CART_QUANTITY_MAX, item.quantity + quantity),
          }
        : item,
    );
  }
  if (items.length >= CART_LINES_MAX) return items;
  return [...items, { sku, quantity }];
}

/** The list with a product's quantity set; 0 takes it out. */
export function withQuantity(
  items: CartItem[],
  sku: string,
  quantity: number,
): CartItem[] {
  if (quantity < 1) return items.filter((item) => !sameSku(item.sku, sku));
  return items.map((item) =>
    sameSku(item.sku, sku)
      ? { ...item, quantity: Math.min(CART_QUANTITY_MAX, quantity) }
      : item,
  );
}

/** How many pieces are in the cart. */
export function cartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
