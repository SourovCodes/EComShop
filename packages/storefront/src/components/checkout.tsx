'use client';

import {
  ORDER_REFERENCE_MAX,
  type OrganizationLocation,
  type StorefrontCart,
} from '@ecomshop/shared';
import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { priceCart } from '../lib/cart-actions';
import { writeCart } from '../lib/cart-store';
import { formatPrice } from '../lib/format';
import type { AccountTexts, Language } from '../lib/i18n';
import { placeOrder, type PlaceOrderError } from '../lib/order-actions';
import { AccountNotice, AddressLines } from './account';
import { useCart } from './cart';

const primaryButton =
  'bg-primary hover:bg-primary-strong inline-flex h-14 w-full items-center justify-center rounded-full px-7 text-lg font-extrabold text-white disabled:opacity-60';

/**
 * The checkout: the cart from this browser priced once more, where to
 * send it, and the button that places the order and goes on to Stripe's
 * payment page.
 */
export function CheckoutView({
  language,
  a,
  locations,
  pricesIncludeVat,
}: {
  language: Language;
  a: AccountTexts;
  /** The delivery addresses this member may use, the default first. */
  locations: OrganizationLocation[];
  pricesIncludeVat: boolean;
}) {
  const { shopId, items } = useCart();
  const [cart, setCart] = useState<StorefrontCart | null | 'failed'>(null);
  const [locationId, setLocationId] = useState(
    (locations.find((each) => each.isDefault) ?? locations[0])?.id ?? '',
  );
  const [reference, setReference] = useState('');
  const [error, setError] = useState<PlaceOrderError>();
  const [pending, start] = useTransition();
  // Asked again after a refused order (`round`), to show what changed.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (items.length === 0) return;
    let current = true;
    void priceCart(shopId, { items }).then((priced) => {
      if (current) setCart(priced ?? 'failed');
    });
    return () => {
      current = false;
    };
  }, [shopId, items, round]);

  const cartHref = `/${language}/cart`;
  if (items.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-body">{a.checkoutEmpty}</p>
        <Link href={`/${language}/products`} className={linkClass}>
          {a.checkoutToCart}
        </Link>
      </div>
    );
  }
  if (cart === null) return <p className="text-muted">{a.loading}</p>;
  if (cart === 'failed') {
    return <AccountNotice tone="error">{a.errorGeneral}</AccountNotice>;
  }
  // Anything to sort out first is done in the cart.
  const ready =
    cart.orderable &&
    cart.removed.length === 0 &&
    cart.lines.every((line) =>
      items.some(
        (item) =>
          item.sku.toLowerCase() === line.product.sku.toLowerCase() &&
          item.quantity === line.quantity,
      ),
    );
  if (!ready) {
    return (
      <div className="space-y-4">
        <AccountNotice tone="error">{a.checkoutChanged}</AccountNotice>
        <Link href={cartHref} className={linkClass}>
          {a.checkoutToCart}
        </Link>
      </div>
    );
  }
  if (locations.length === 0) {
    return <AccountNotice tone="error">{a.checkoutNoLocation}</AccountNotice>;
  }

  function order() {
    if (cart === null || cart === 'failed') return;
    setError(undefined);
    start(async () => {
      const answer = await placeOrder(
        { shopId, language },
        { items, locationId, reference, total: cart.total },
      );
      if ('paymentUrl' in answer) {
        window.location.assign(answer.paymentUrl);
        // Keeps the button busy until the browser has left.
        await new Promise(() => {});
        return;
      }
      setError(answer.error);
      if (answer.error === 'checkoutChanged') setRound((n) => n + 1);
    });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:items-start">
      <div className="space-y-8">
        <fieldset className="space-y-3">
          <legend className="font-heading text-heading mb-3 text-xl font-semibold">
            {a.checkoutDelivery}
          </legend>
          {locations.map((location) => (
            <label
              key={location.id}
              className={`rounded-card flex cursor-pointer gap-3 border-2 bg-white p-4 ${
                location.id === locationId ? 'border-primary' : 'border-line'
              }`}
            >
              <input
                type="radio"
                name="location"
                value={location.id}
                checked={location.id === locationId}
                onChange={() => setLocationId(location.id)}
                className="accent-primary mt-1 size-5 shrink-0"
              />
              <span>
                <span className="text-heading block font-bold">
                  {location.name}
                </span>
                <AddressLines address={location} />
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="text-heading mb-1 block text-sm font-bold">
            {a.checkoutReference}
            <span className="text-muted font-normal"> ({a.optional})</span>
          </span>
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            maxLength={ORDER_REFERENCE_MAX}
            className="border-line text-heading focus:border-primary rounded-control h-12 w-full border-2 bg-white px-3.5 text-base outline-none"
          />
          <span className="text-muted mt-1 block text-xs">
            {a.checkoutReferenceHint}
          </span>
        </label>
      </div>

      <section className="border-line rounded-card space-y-4 border-2 bg-white p-5">
        <h2 className="font-heading text-heading text-xl font-semibold">
          {a.checkoutSummary}
        </h2>
        <ul className="divide-line divide-y-2 text-sm">
          {cart.lines.map((line) => (
            <li key={line.product.sku} className="flex gap-3 py-2.5">
              <span className="text-heading w-9 shrink-0 font-bold tabular-nums">
                {line.quantity} ×
              </span>
              <span className="text-body min-w-0 flex-1">
                {line.product.name}
              </span>
              <span className="text-heading font-bold tabular-nums">
                {formatPrice(line.total ?? 0, language)}
              </span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt>{a.subtotal}</dt>
            <dd className="tabular-nums">
              {formatPrice(cart.subtotal, language)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>{a.shipping}</dt>
            <dd className="tabular-nums">
              {cart.shipping === 0
                ? a.shippingFree
                : formatPrice(cart.shipping, language)}
            </dd>
          </div>
          <div className="border-line text-heading flex items-baseline justify-between border-t-2 pt-3">
            <dt className="font-bold">
              {a.total}{' '}
              <span className="text-muted text-xs font-normal">
                {pricesIncludeVat ? a.vatIncluded : a.vatExcluded}
              </span>
            </dt>
            <dd className="font-heading text-2xl font-semibold tabular-nums">
              {formatPrice(cart.total, language)}
            </dd>
          </div>
        </dl>
        {error && <AccountNotice tone="error">{a[error]}</AccountNotice>}
        <button
          type="button"
          disabled={pending}
          onClick={order}
          className={primaryButton}
        >
          {a.checkoutPay}
        </button>
        <p className="text-muted text-xs">{a.checkoutPayHint}</p>
      </section>
    </div>
  );
}

const linkClass = 'text-primary font-bold underline-offset-4 hover:underline';

/**
 * Empties this shop's cart, once: on the order page the customer comes
 * back to from a payment that went through.
 */
export function ClearCart() {
  const { shopId } = useCart();
  useEffect(() => {
    writeCart(shopId, []);
  }, [shopId]);
  return null;
}
