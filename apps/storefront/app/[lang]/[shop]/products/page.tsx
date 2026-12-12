import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { first, ProductListing } from '@/components/product-listing';
import { pageContext, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[lang]/[shop]/products'>): Promise<Metadata> {
  return pageTitle(params, (t) => t.allProducts);
}

async function ProductsPageContent({
  params,
  searchParams,
}: PageProps<'/[lang]/[shop]/products'>) {
  const context = await pageContext(params);
  const { language, t } = context;
  const query = await searchParams;
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.allProducts }]} />
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        {t.allProducts}
      </h1>
      <ProductListing
        context={context}
        path={`/${language}/products`}
        params={{ page: first(query.page), sort: first(query.sort) }}
        empty={t.noProductsInShop}
      />
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function ProductsPage(
  props: PageProps<'/[lang]/[shop]/products'>,
) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductsPageContent {...props} />
    </Suspense>
  );
}
