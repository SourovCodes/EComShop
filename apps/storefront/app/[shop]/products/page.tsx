import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { first, ProductListing } from '@/components/product-listing';
import { pageShop, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[shop]/products'>): Promise<Metadata> {
  return pageTitle(params, 'Alle Produkte');
}

async function ProductsPageContent({
  params,
  searchParams,
}: PageProps<'/[shop]/products'>) {
  const shop = await pageShop(params);
  const query = await searchParams;
  return (
    <main>
      <Breadcrumbs items={[{ name: 'Alle Produkte' }]} />
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        Alle Produkte
      </h1>
      <ProductListing
        shop={shop}
        path="/products"
        params={{ page: first(query.page), sort: first(query.sort) }}
        empty="Dieser Shop hat noch keine Produkte."
      />
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function ProductsPage(props: PageProps<'/[shop]/products'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductsPageContent {...props} />
    </Suspense>
  );
}
