'use server';

import {
  cartInputSchema,
  type CartInput,
  type StorefrontCart,
} from '@ecomshop/shared';
import { API } from './api';

/**
 * What a cart is right now, asked from the browser through this app's
 * server (the API is reached from there, never from the browser). Null
 * when the cart or the shop can't be read.
 */
export async function priceCart(
  shopId: string,
  input: CartInput,
): Promise<StorefrontCart | null> {
  const body = cartInputSchema.safeParse(input);
  if (!body.success || !/^[0-9a-f-]{36}$/i.test(shopId)) return null;
  try {
    const response = await fetch(`${API}/storefront/shops/${shopId}/cart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body.data),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return (await response.json()) as StorefrontCart;
  } catch {
    return null;
  }
}
