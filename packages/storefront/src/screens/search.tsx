import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { first, ProductListing } from '../components/product-listing';
import { pageContext, pageTitle } from '../lib/page';
import type { ScreenProps } from './products';

// The search: /<language>/search?q=

export function searchMetadata(
  shopKey: string,
  params: ScreenProps['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.searchTitle);
}

async function Content({ shopKey, params, searchParams }: ScreenProps) {
  const context = await pageContext(shopKey, params);
  const { language, t } = context;
  const query = await searchParams;
  const q = (first(query.q) ?? '').trim().slice(0, 200);
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.searchTitle }]} />
      <PageTitle>{q ? t.searchFor(q) : t.searchTitle}</PageTitle>
      {q ? (
        <ProductListing
          context={context}
          path={`/${language}/search`}
          fixed={{ q }}
          q={q}
          params={{
            page: first(query.page),
            sort: first(query.sort),
            stock: first(query.stock),
          }}
          empty={t.noResults}
          wide
        />
      ) : (
        <p className="text-muted rounded-card bg-surface px-6 py-16 text-center">
          {t.enterSearch}
        </p>
      )}
    </main>
  );
}

export function SearchScreen(props: ScreenProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
