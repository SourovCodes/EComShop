import {
  CART_LINES_MAX,
  CART_QUANTITY_MAX,
  shippingCost,
  type CartInputData,
  type StorefrontCart,
} from '@ecomshop/shared';

// The visitor's cart: SKUs and quantities in the browser's localStorage,
// one per shop. Prices and names are asked from the API when shown
// (priceCart); its last answer is kept beside the list, only to have
// something to show at once while the API is asked again.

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

/** What the shop charges for sending an order (from its public answer). */
export type ShippingRule = {
  shippingFee: number | null;
  freeShippingFrom: number | null;
};

/**
 * The cart as it will most likely be after a change in the browser, worked
 * out from the API's last answer: the same products with the browser's
 * quantities, and the sums done again. Shown at once, until the API has
 * answered for the new list (it alone decides). A product the last answer
 * didn't have is left out until then.
 */
export function estimateCart(
  priced: StorefrontCart,
  items: CartItem[],
  rule: ShippingRule,
): StorefrontCart {
  const lines = items.flatMap((item) => {
    const line = priced.lines.find((each) =>
      sameSku(each.product.sku, item.sku),
    );
    if (!line) return [];
    const price = line.product.price;
    return [
      {
        ...line,
        quantity: item.quantity,
        total: price === null ? null : price * item.quantity,
      },
    ];
  });
  const subtotal = lines.reduce(
    (sum, line) => sum + (line.problem ? 0 : (line.total ?? 0)),
    0,
  );
  const shipping = subtotal > 0 ? shippingCost(rule, subtotal) : 0;
  return {
    lines,
    removed: priced.removed,
    subtotal,
    shipping,
    total: subtotal + shipping,
    orderable: lines.length > 0 && lines.every((line) => !line.problem),
  };
}

const pricedKey = (shopId: string) => `cart-priced:${shopId}`;

/** The API's last answer for this shop's cart, kept to show at once. */
export function readPriced(shopId: string): StorefrontCart | null {
  try {
    const text = window.localStorage.getItem(pricedKey(shopId));
    const cart = text ? (JSON.parse(text) as StorefrontCart) : null;
    return cart && Array.isArray(cart.lines) ? cart : null;
  } catch {
    return null;
  }
}

export function writePriced(shopId: string, cart: StorefrontCart | null) {
  try {
    if (cart) {
      window.localStorage.setItem(pricedKey(shopId), JSON.stringify(cart));
    } else {
      window.localStorage.removeItem(pricedKey(shopId));
    }
  } catch {
    // Not kept: the next visit asks first.
  }
}
