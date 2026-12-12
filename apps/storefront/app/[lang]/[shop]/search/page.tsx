import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { first, ProductListing } from '@/components/product-listing';
import { pageContext, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[lang]/[shop]/search'>): Promise<Metadata> {
  return pageTitle(params, (t) => t.searchTitle);
}

async function SearchPageContent({
  params,
  searchParams,
}: PageProps<'/[lang]/[shop]/search'>) {
  const context = await pageContext(params);
  const { language, t } = context;
  const query = await searchParams;
  const q = (first(query.q) ?? '').trim().slice(0, 200);
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.searchTitle }]} />
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        {q ? t.searchFor(q) : t.searchTitle}
      </h1>
      {q ? (
        <ProductListing
          context={context}
          path={`/${language}/search`}
          fixed={{ q }}
          q={q}
          params={{ page: first(query.page), sort: first(query.sort) }}
          empty={t.noResults}
        />
      ) : (
        <p className="py-12 text-center text-neutral-500">{t.enterSearch}</p>
      )}
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function SearchPage(props: PageProps<'/[lang]/[shop]/search'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchPageContent {...props} />
    </Suspense>
  );
}
