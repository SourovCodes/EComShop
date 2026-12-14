'use client';

import {
  CART_QUANTITY_MAX,
  fitQuantity,
  type StorefrontCart,
  type StorefrontCartLine,
} from '@ecomshop/shared';
import Image from 'next/image';
import Link from 'next/link';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { priceCart } from '../lib/cart-actions';
import {
  cartCount,
  emptyCart,
  estimateCart,
  readCart,
  readPriced,
  subscribeCart,
  withAdded,
  withQuantity,
  writeCart,
  writePriced,
  type CartItem,
  type ShippingRule,
} from '../lib/cart-store';
import { formatPrice } from '../lib/format';
import type { Language } from '../lib/i18n';

// The cart's parts that run in the browser. The cart itself is a list of
// SKUs and quantities in localStorage (lib/cart-store); what it costs is
// asked from the API whenever it is shown. Texts come in as plain strings
// from the server pages, in the visitor's language.

const ShopContext = createContext<string | null>(null);

/** Around everything that shows or changes the cart of this shop. */
export function CartProvider({
  shopId,
  children,
}: {
  shopId: string;
  children: ReactNode;
}) {
  return <ShopContext value={shopId}>{children}</ShopContext>;
}

const yes = () => true;
const no = () => false;

/**
 * The cart's items and its shop. `loaded` is false on the server and
 * until the browser has taken the page over: the items are empty then,
 * whatever is in the cart.
 */
export function useCart(): {
  shopId: string;
  items: CartItem[];
  loaded: boolean;
} {
  const shopId = useContext(ShopContext);
  if (!shopId) throw new Error('The cart needs a CartProvider around it');
  const items = useSyncExternalStore(
    subscribeCart,
    () => readCart(shopId),
    emptyCart,
  );
  const loaded = useSyncExternalStore(subscribeCart, yes, no);
  return { shopId, items, loaded };
}

/** How many pieces are in the cart, as a small badge; nothing when empty. */
export function CartCount({ className = '' }: { className?: string }) {
  const count = cartCount(useCart().items);
  if (count === 0) return null;
  return (
    <span
      className={`bg-primary inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-bold text-white tabular-nums ${className}`}
    >
      {count > 999 ? '999+' : count}
    </span>
  );
}

export type QuantityLabels = {
  quantity: string;
  decrease: string;
  increase: string;
};

/** Minus, the number, plus: in the product's steps, never under its minimum. */
function QuantityStepper({
  value,
  minQuantity,
  quantityStep,
  onChange,
  labels,
  size = 'md',
}: {
  value: number;
  minQuantity: number | null;
  quantityStep: number | null;
  onChange: (quantity: number) => void;
  labels: QuantityLabels;
  size?: 'md' | 'lg';
}) {
  const min = fitQuantity(1, minQuantity, quantityStep);
  const step = Math.max(1, quantityStep ?? 1);
  const [draft, setDraft] = useState<string | null>(null);
  const button = `text-heading flex shrink-0 items-center justify-center rounded-full bg-white font-bold disabled:opacity-35 ${size === 'lg' ? 'size-11 text-xl' : 'size-9 text-lg'}`;
  return (
    <div
      className={`bg-surface inline-flex items-center gap-1 rounded-full p-1 ${size === 'lg' ? 'h-14' : 'h-11'}`}
    >
      <button
        type="button"
        aria-label={labels.decrease}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
        className={button}
      >
        −
      </button>
      <input
        aria-label={labels.quantity}
        inputMode="numeric"
        value={draft ?? String(value)}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={() => {
          if (draft !== null && draft !== '') {
            onChange(fitQuantity(Number(draft), minQuantity, quantityStep));
          }
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className="text-heading w-12 bg-transparent text-center text-base font-bold tabular-nums outline-none"
      />
      <button
        type="button"
        aria-label={labels.increase}
        disabled={value + step > CART_QUANTITY_MAX}
        onClick={() => onChange(value + step)}
        className={button}
      >
        +
      </button>
    </div>
  );
}

/**
 * On a product's page: pick a quantity and put it in the cart. After that
 * the button says so and a link leads to the cart.
 */
export function AddToCart({
  sku,
  minQuantity,
  quantityStep,
  cartHref,
  labels,
  buttonClassName = 'bg-primary hover:bg-primary-strong rounded-full text-white',
}: {
  sku: string;
  minQuantity: number | null;
  quantityStep: number | null;
  cartHref: string;
  labels: QuantityLabels & { add: string; added: string; toCart: string };
  /** The shop's own look for the button (colours, corners, shadow). */
  buttonClassName?: string;
}) {
  const { shopId, items } = useCart();
  const [quantity, setQuantity] = useState(() =>
    fitQuantity(1, minQuantity, quantityStep),
  );
  const [added, setAdded] = useState(false);
  const inCart = items.some(
    (item) => item.sku.toLowerCase() === sku.toLowerCase(),
  );
  return (
    <div>
      <div className="flex items-center gap-3">
        <QuantityStepper
          value={quantity}
          minQuantity={minQuantity}
          quantityStep={quantityStep}
          onChange={(next) => {
            setQuantity(next);
            setAdded(false);
          }}
          labels={labels}
          size="lg"
        />
        <button
          type="button"
          onClick={() => {
            writeCart(shopId, withAdded(readCart(shopId), sku, quantity));
            setAdded(true);
          }}
          className={`inline-flex h-14 min-w-0 flex-1 items-center justify-center gap-2 px-5 text-lg font-extrabold ${buttonClassName}`}
        >
          <CartIcon className="size-5 shrink-0" />
          <span className="truncate" aria-live="polite">
            {added ? labels.added : labels.add}
          </span>
        </button>
      </div>
      {(added || inCart) && (
        <Link
          href={cartHref}
          className="text-primary hover:text-primary-strong mt-3 inline-flex items-center gap-1 text-sm font-bold"
        >
          {labels.toCart}
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <path d="M4 10h12m-5-5 5 5-5 5" />
          </svg>
        </Link>
      )}
    </div>
  );
}

export function CartIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 4h2.2l2.3 11h10.2l2-8H6.3" />
      <circle cx="9" cy="19.5" r="1.4" />
      <circle cx="17" cy="19.5" r="1.4" />
    </svg>
  );
}

export type CartLabels = QuantityLabels & {
  empty: string;
  loading: string;
  error: string;
  retry: string;
  continueShopping: string;
  remove: string;
  subtotal: string;
  shipping: string;
  shippingFree: string;
  total: string;
  /** With `{amount}`. */
  freeShippingMissing: string;
  freeShippingReached: string;
  /** With `{skus}`. */
  removed: string;
  problems: string;
  outOfStock: string;
  noPrice: string;
  /** "inkl. MwSt." or "exkl. MwSt." for this shop. */
  vat: string;
  sku: string;
};

function sameItems(a: CartItem[], b: CartItem[]) {
  return (
    a.length === b.length &&
    a.every(
      (item, index) =>
        item.sku === b[index].sku && item.quantity === b[index].quantity,
    )
  );
}

/**
 * The cart's page: its lines with quantities to change, shipping and the
 * total. A change shows at once, worked out here from the API's last
 * answer (estimateCart), and the API is asked again a moment later; its
 * answer is what counts. A visit starts from the last answer kept in the
 * browser, so the cart is there without a wait. `children` is the
 * shop's way on from here (to the checkout), shown under the total when
 * the cart can be ordered.
 */
export function CartView({
  language,
  productsHref,
  shipping: rule,
  labels,
  children,
}: {
  language: Language;
  productsHref: string;
  /** The shop's shipping fee and its amount for free shipping. */
  shipping: ShippingRule;
  labels: CartLabels;
  children?: ReactNode;
}) {
  const { shopId, items } = useCart();
  const [cart, setCart] = useState<StorefrontCart | null>(null);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    const known = cart ?? (items.length ? readPriced(shopId) : null);
    // A moment's wait, so quick taps on plus ask once.
    const timer = setTimeout(
      () => {
        void (async () => {
          const priced = items.length
            ? await priceCart(shopId, { items })
            : null;
          if (id !== request.current) return;
          setReady(true);
          if (items.length && !priced) {
            setFailed(true);
            return;
          }
          setFailed(false);
          setCart(priced);
          writePriced(shopId, priced);
          if (!priced) return;
          if (priced.removed.length) {
            setRemoved((before) => [
              ...new Set([...before, ...priced.removed]),
            ]);
          }
          // What the API made of the list (fitted quantities, products no
          // longer sold taken out) is the cart from now on.
          const kept = priced.lines.map((line) => ({
            sku: line.product.sku,
            quantity: line.quantity,
          }));
          if (!sameItems(kept, items)) writeCart(shopId, kept);
        })();
      },
      // Not for a product the last answer doesn't have: it shows only
      // once the API has answered.
      known &&
        items.every((item) =>
          known.lines.some(
            (line) => line.product.sku.toLowerCase() === item.sku.toLowerCase(),
          ),
        )
        ? 400
        : 0,
    );
    return () => clearTimeout(timer);
    // `cart` only picks the wait: asking again when it changes would loop.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [shopId, items, attempt]);

  // What is shown: the last answer (this visit's, else the one kept in the
  // browser) with the browser's quantities. The items are empty while the
  // page is put together from the server's HTML, so that matches it.
  const { shippingFee } = rule;
  const freeShippingFrom = shippingFee === null ? null : rule.freeShippingFrom;
  const hasItems = items.length > 0;
  const last = useMemo(
    () => cart ?? (hasItems ? readPriced(shopId) : null),
    [cart, hasItems, shopId],
  );
  const shown = useMemo(
    () =>
      last
        ? estimateCart(last, items, { shippingFee, freeShippingFrom })
        : null,
    [last, items, shippingFee, freeShippingFrom],
  );
  const price = (rappen: number) => formatPrice(rappen, language);
  const box = 'rounded-card border-line border-2 bg-white';
  const note = (
    <>
      {removed.length > 0 && (
        <p className="bg-surface text-heading rounded-card mb-4 px-4 py-3 text-sm font-semibold">
          {labels.removed.replace('{skus}', removed.join(', '))}
        </p>
      )}
    </>
  );

  if (!ready && !last) {
    return (
      <p aria-busy className="text-muted py-16 text-center">
        {labels.loading}
      </p>
    );
  }
  if (failed && !last) {
    return (
      <div className="bg-surface rounded-card px-6 py-12 text-center">
        <p className="text-heading font-semibold">{labels.error}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="bg-heading mt-5 inline-flex h-11 items-center rounded-full px-6 text-sm font-bold text-white"
        >
          {labels.retry}
        </button>
      </div>
    );
  }
  if (!shown || shown.lines.length === 0) {
    return (
      <>
        {note}
        <div className="bg-surface rounded-card px-6 py-14 text-center">
          <CartIcon className="text-muted mx-auto size-12" />
          <p className="text-heading mt-4 text-lg font-semibold">
            {labels.empty}
          </p>
          <Link
            href={productsHref}
            className="bg-primary hover:bg-primary-strong mt-6 inline-flex h-12 items-center rounded-full px-7 font-bold text-white"
          >
            {labels.continueShopping}
          </Link>
        </div>
      </>
    );
  }

  const missing =
    freeShippingFrom !== null && shown.subtotal < freeShippingFrom
      ? freeShippingFrom - shown.subtotal
      : 0;
  const setQuantity = (line: StorefrontCartLine, quantity: number) =>
    writeCart(
      shopId,
      withQuantity(readCart(shopId), line.product.sku, quantity),
    );
  return (
    <div className="lg:grid lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-8">
      <div>
        {note}
        <ul className="space-y-3">
          {shown.lines.map((line) => {
            const { product } = line;
            const href = `/${language}/p/${product.sku}`;
            return (
              <li key={product.id} className={`${box} flex gap-3 p-3 sm:gap-4`}>
                <Link
                  href={href}
                  className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-white sm:size-24"
                >
                  {product.thumbnailUrl && (
                    <Image
                      src={product.thumbnailUrl}
                      alt=""
                      fill
                      unoptimized
                      sizes="96px"
                      className="object-contain"
                    />
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={href}
                        className="text-heading line-clamp-2 text-[15px] leading-snug font-bold hover:underline"
                      >
                        {product.name}
                      </Link>
                      <p className="text-muted mt-0.5 text-xs">
                        {labels.sku} {product.sku}
                        {product.price !== null && (
                          <> · {price(product.price)}</>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`${labels.remove}: ${product.name}`}
                      onClick={() => setQuantity(line, 0)}
                      className="text-muted hover:text-primary hover:bg-surface -mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-full"
                    >
                      <svg
                        aria-hidden
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        className="size-5"
                      >
                        <path d="m5 5 10 10M15 5 5 15" />
                      </svg>
                    </button>
                  </div>
                  {line.problem && (
                    <p className="text-primary mt-1 text-sm font-bold">
                      {line.problem === 'outOfStock'
                        ? labels.outOfStock
                        : labels.noPrice}
                    </p>
                  )}
                  <div className="mt-auto flex items-end justify-between gap-3 pt-3">
                    <QuantityStepper
                      value={line.quantity}
                      minQuantity={line.minQuantity}
                      quantityStep={line.quantityStep}
                      onChange={(quantity) => setQuantity(line, quantity)}
                      labels={labels}
                    />
                    {line.total !== null && (
                      <p
                        className={`font-heading text-heading text-lg font-semibold tabular-nums ${line.problem ? 'line-through opacity-50' : ''}`}
                      >
                        {price(line.total)}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <Link
          href={productsHref}
          className="text-primary hover:text-primary-strong mt-4 inline-flex items-center gap-1 text-sm font-bold"
        >
          {labels.continueShopping}
        </Link>
      </div>
      <aside
        className={`${box} mt-6 p-5 lg:sticky lg:top-[calc(var(--header-height,7rem)+1rem)] lg:mt-0`}
      >
        {freeShippingFrom !== null && shown.subtotal > 0 && (
          <p className="bg-surface text-heading mb-4 rounded-2xl px-4 py-3 text-sm font-semibold">
            {missing > 0
              ? labels.freeShippingMissing.replace('{amount}', price(missing))
              : labels.freeShippingReached}
          </p>
        )}
        <dl className="space-y-2 text-[15px]">
          <div className="flex justify-between gap-4">
            <dt>{labels.subtotal}</dt>
            <dd className="text-heading font-semibold tabular-nums">
              {price(shown.subtotal)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{labels.shipping}</dt>
            <dd className="text-heading font-semibold tabular-nums">
              {shown.shipping > 0 ? price(shown.shipping) : labels.shippingFree}
            </dd>
          </div>
          <div className="border-line flex items-baseline justify-between gap-4 border-t-2 pt-3">
            <dt className="text-heading font-bold">{labels.total}</dt>
            <dd className="text-right">
              <span className="font-heading text-heading text-2xl font-semibold tabular-nums">
                {price(shown.total)}
              </span>
              <span className="text-muted block text-xs">{labels.vat}</span>
            </dd>
          </div>
        </dl>
        {shown.orderable ? (
          children && <div className="mt-5">{children}</div>
        ) : (
          <p className="text-primary mt-4 text-sm font-bold">
            {labels.problems}
          </p>
        )}
      </aside>
    </div>
  );
}
