import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CartView } from '../components/cart';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { pageContext, pageTitle, type PageContext } from '../lib/page';
import type { ScreenProps } from './products';

// The cart: /<language>/cart. The list is in the visitor's browser, so
// the page's frame comes from the server and the cart fills in there.

export function cartMetadata(
  shopKey: string,
  params: ScreenProps['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.cart);
}

type Props = Omit<ScreenProps, 'searchParams'> & {
  /** The shop's way on from a cart that can be ordered (its checkout). */
  next?: (context: PageContext) => ReactNode;
};

async function Content({ shopKey, params, next }: Props) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.cart }]} />
      <PageTitle>{t.cart}</PageTitle>
      <CartView
        language={language}
        productsHref={`/${language}/products`}
        shipping={{
          shippingFee: shop.shippingFee,
          freeShippingFrom: shop.freeShippingFrom,
        }}
        labels={{
          quantity: t.quantity,
          decrease: t.decrease,
          increase: t.increase,
          empty: t.cartEmpty,
          loading: t.cartLoading,
          error: t.cartError,
          retry: t.retry,
          continueShopping: t.continueShopping,
          remove: t.remove,
          subtotal: t.subtotal,
          shipping: t.shipping,
          shippingFree: t.shippingFree,
          total: t.total,
          freeShippingMissing: t.freeShippingMissing,
          freeShippingReached: t.freeShippingReached,
          removed: t.cartRemoved,
          problems: t.cartProblems,
          outOfStock: t.outOfStock,
          noPrice: t.priceOnRequest,
          vat: t.vat(shop.pricesIncludeVat),
          sku: t.sku,
        }}
      >
        {next?.(context)}
      </CartView>
    </main>
  );
}

export function CartScreen(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton shape="boxes" />}>
      <Content {...props} />
    </Suspense>
  );
}
