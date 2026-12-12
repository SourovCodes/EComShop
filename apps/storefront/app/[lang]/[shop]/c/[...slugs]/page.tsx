import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { CategoryCards } from '@/components/category-cards';
import { first, ProductListing } from '@/components/product-listing';
import { getCategories } from '@/lib/api';
import { categoryTree } from '@/lib/categories';
import { isLanguage } from '@/lib/i18n';
import { pageContext, pageTitle } from '@/lib/page';

type Props = PageProps<'/[lang]/[shop]/c/[...slugs]'>;

/** The category a path of slugs names, if the shop shows it. */
async function findCategory(params: Props['params']) {
  const { lang, shop, slugs } = await params;
  if (!isLanguage(lang)) return undefined;
  const { byPath } = categoryTree(await getCategories(shop, lang), lang);
  return byPath.get(slugs.map((slug) => slug.toLowerCase()).join('/'));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // An unknown shop has no categories: the page itself says not found.
  const category = await findCategory(params).catch(() => undefined);
  return pageTitle(params, category?.name);
}

async function CategoryPageContent({ params, searchParams }: Props) {
  const context = await pageContext(params);
  const { t } = context;
  const category = await findCategory(params);
  if (!category) notFound();
  const query = await searchParams;
  return (
    <main>
      <Breadcrumbs
        context={context}
        items={category.trail.map((step) =>
          step === category
            ? { name: step.name }
            : { name: step.name, href: step.href },
        )}
      />
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        {category.name}
      </h1>
      {category.children.length > 0 && (
        <div className="mb-8">
          <CategoryCards categories={category.children} />
        </div>
      )}
      <ProductListing
        context={context}
        path={category.href}
        category={category.id}
        params={{ page: first(query.page), sort: first(query.sort) }}
        empty={t.noProductsInCategory}
      />
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function CategoryPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CategoryPageContent {...props} />
    </Suspense>
  );
}
