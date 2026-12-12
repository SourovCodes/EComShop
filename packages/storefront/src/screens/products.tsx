import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CatalogLayout } from '../components/catalog-layout';
import { CategoryChips } from '../components/category-cards';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { first, ProductListing } from '../components/product-listing';
import { getCategories } from '../lib/api';
import { categoryTree } from '../lib/categories';
import { pageContext, pageTitle } from '../lib/page';

// Every product of the shop: /<language>/products. A shop's app shows it
// from its own app/[lang]/products/page.tsx, passing its shop's key.

export type ScreenProps = {
  /** The shop the app is for (its key in SHOPS, shared). */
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
  const { shop, language, t } = context;
  const query = await searchParams;
  const { roots } = categoryTree(
    await getCategories(shop.id, language),
    language,
  );
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.allProducts }]} />
      <CatalogLayout context={context}>
        <PageTitle>{t.allProducts}</PageTitle>
        <div className="lg:hidden">
          <CategoryChips categories={roots} />
        </div>
        <ProductListing
          context={context}
          path={`/${language}/products`}
          params={{
            page: first(query.page),
            sort: first(query.sort),
            stock: first(query.stock),
          }}
          empty={t.noProductsInShop}
        />
      </CatalogLayout>
    </main>
  );
}

// The page reads its address and the catalog, known only per request: the
// placeholder shows until that has loaded.
export function ProductsScreen(props: ScreenProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
