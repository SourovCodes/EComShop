import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListingSkeleton } from '../components/page-skeleton';
import { first, ProductListing } from '../components/product-listing';
import { pageContext, pageTitle } from '../lib/page';

// Every product of the shop: /<language>/products. A shop's app shows it
// from its own page, passing its shop's key, inside the CatalogFrame (the
// app's layout for these pages), which has the title and the categories.

export type ScreenProps = {
  /** The shop the app is for, by its short name. */
  shopKey: string;
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function productsMetadata(
  shopKey: string,
  params: ScreenProps['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.allProducts);
}

async function Content({ shopKey, params, searchParams }: ScreenProps) {
  const context = await pageContext(shopKey, params);
  const query = await searchParams;
  return (
    <ProductListing
      context={context}
      path={`/${context.language}/products`}
      params={{
        page: first(query.page),
        sort: first(query.sort),
        stock: first(query.stock),
      }}
      empty={context.t.noProductsInShop}
    />
  );
}

// The list is known only per request: cards hold its place until then.
export function ProductsScreen(props: ScreenProps) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
