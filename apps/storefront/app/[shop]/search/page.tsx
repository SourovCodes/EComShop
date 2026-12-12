import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { first, ProductListing } from '@/components/product-listing';
import { pageShop, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[shop]/search'>): Promise<Metadata> {
  return pageTitle(params, 'Suche');
}

async function SearchPageContent({
  params,
  searchParams,
}: PageProps<'/[shop]/search'>) {
  const shop = await pageShop(params);
  const query = await searchParams;
  const q = (first(query.q) ?? '').trim().slice(0, 200);
  return (
    <main>
      <Breadcrumbs items={[{ name: 'Suche' }]} />
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        {q ? `Suche nach «${q}»` : 'Suche'}
      </h1>
      {q ? (
        <ProductListing
          shop={shop}
          path="/search"
          fixed={{ q }}
          q={q}
          params={{ page: first(query.page), sort: first(query.sort) }}
          empty="Keine Produkte gefunden."
        />
      ) : (
        <p className="py-12 text-center text-neutral-500">
          Geben Sie oben einen Suchbegriff ein.
        </p>
      )}
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function SearchPage(props: PageProps<'/[shop]/search'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchPageContent {...props} />
    </Suspense>
  );
}
