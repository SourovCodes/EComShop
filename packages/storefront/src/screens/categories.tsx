import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CategoryTiles } from '../components/category-cards';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { getCategories } from '../lib/api';
import { categoryTree } from '../lib/categories';
import { pageContext, pageTitle } from '../lib/page';
import type { ScreenProps } from './products';

// Every category at a glance, the way into the catalog on a phone:
// /<language>/categories. Each top category with the ones under it as
// tiles; a top category with none under it is a tile of its own.

export function categoriesMetadata(
  shopKey: string,
  params: ScreenProps['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.categories);
}

async function Content({ shopKey, params }: Omit<ScreenProps, 'searchParams'>) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const { roots } = categoryTree(
    await getCategories(shop.id, language),
    language,
  );
  const parents = roots.filter((root) => root.children.length > 0);
  const single = roots.filter((root) => root.children.length === 0);
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.categories }]} />
      <PageTitle>{t.categories}</PageTitle>
      {roots.length === 0 ? (
        <p className="text-muted rounded-card bg-surface px-6 py-16 text-center">
          <Link href={`/${language}/products`} className="underline">
            {t.allProducts}
          </Link>
        </p>
      ) : (
        <div className="space-y-10">
          {parents.map((root) => (
            <section key={root.id} aria-labelledby={`category-${root.id}`}>
              <div className="mb-4 flex items-end justify-between gap-4">
                <h2
                  id={`category-${root.id}`}
                  className="font-heading text-heading text-lg font-bold tracking-tight"
                >
                  {root.name}
                </h2>
                <Link
                  href={root.href}
                  className="text-primary hover:text-primary-strong shrink-0 text-sm font-semibold"
                >
                  {t.seeAll}
                </Link>
              </div>
              <CategoryTiles categories={root.children} />
            </section>
          ))}
          {single.length > 0 && (
            <section aria-label={t.categories}>
              {parents.length > 0 && (
                <h2 className="font-heading text-heading mb-4 text-lg font-bold tracking-tight">
                  {t.moreCategories}
                </h2>
              )}
              <CategoryTiles categories={single} />
            </section>
          )}
        </div>
      )}
    </main>
  );
}

export function CategoriesScreen(props: Omit<ScreenProps, 'searchParams'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
