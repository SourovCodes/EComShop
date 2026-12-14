'use server';

import {
  orderInputSchema,
  type OrderCheckout,
  type OrderInput,
} from '@ecomshop/shared';
import { accountApi } from './account';
import { isLanguage } from './i18n';

export type PlaceOrderError =
  | 'checkoutChanged'
  | 'checkoutUnavailable'
  | 'errorSession'
  | 'errorNotAllowed'
  | 'errorInput'
  | 'errorGeneral';

/**
 * Places the order for the cart as the customer sees it and answers
 * Stripe's payment page to go to, or why not (a key of the account texts).
 */
export async function placeOrder(
  place: { shopId: string; language: string },
  input: OrderInput,
): Promise<{ paymentUrl: string } | { error: PlaceOrderError }> {
  const body = orderInputSchema.safeParse(input);
  if (
    !body.success ||
    !/^[0-9a-f-]{36}$/i.test(place.shopId) ||
    !isLanguage(place.language)
  ) {
    return { error: 'errorInput' };
  }
  const answer = await accountApi<OrderCheckout>(place.shopId, 'orders', {
    method: 'POST',
    body: body.data,
  });
  if (answer.ok) {
    const url = answer.data.paymentUrl;
    // Only ever to Stripe's own page.
    return /^https:\/\/[a-z0-9.-]+\.stripe\.com\//.test(url)
      ? { paymentUrl: url }
      : { error: 'checkoutUnavailable' };
  }
  const error: PlaceOrderError =
    answer.status === 409
      ? 'checkoutChanged'
      : answer.status === 503
        ? 'checkoutUnavailable'
        : answer.status === 401
          ? 'errorSession'
          : answer.status === 403
            ? 'errorNotAllowed'
            : answer.status === 400
              ? 'errorInput'
              : 'errorGeneral';
  return { error };
}
