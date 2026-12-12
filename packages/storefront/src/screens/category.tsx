import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CatalogLayout } from '../components/catalog-layout';
import { CategoryChips } from '../components/category-cards';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { first, ProductListing } from '../components/product-listing';
import { getCategories } from '../lib/api';
import { categoryTree } from '../lib/categories';
import { pageContext, pageTitle, type PageContext } from '../lib/page';

// A category, by its path of slugs: /<language>/c/<slugs…>

export type CategoryScreenProps = {
  shopKey: string;
  params: Promise<{ lang: string; slugs: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** The category a path of slugs names, if the shop shows it. */
async function findCategory({ shop, language }: PageContext, slugs: string[]) {
  const { byPath } = categoryTree(
    await getCategories(shop.id, language),
    language,
  );
  return byPath.get(slugs.map((slug) => slug.toLowerCase()).join('/'));
}

export async function categoryMetadata(
  shopKey: string,
  params: CategoryScreenProps['params'],
): Promise<Metadata> {
  // Anything missing: the page itself says not found.
  const category = await pageContext(shopKey, params)
    .then(async (context) => findCategory(context, (await params).slugs))
    .catch(() => undefined);
  return pageTitle(shopKey, params, category?.name);
}

async function Content({ shopKey, params, searchParams }: CategoryScreenProps) {
  const context = await pageContext(shopKey, params);
  const { t } = context;
  const category = await findCategory(context, (await params).slugs);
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
      <CatalogLayout context={context} categoryId={category.id}>
        <PageTitle>{category.name}</PageTitle>
        {/* From lg the sidebar's tree lists these. */}
        {category.children.length > 0 && (
          <div className="lg:hidden">
            <CategoryChips
              categories={category.children}
              first={{
                href: category.href,
                label: t.allIn,
                current: true,
              }}
            />
          </div>
        )}
        <ProductListing
          context={context}
          path={category.href}
          category={category.id}
          params={{
            page: first(query.page),
            sort: first(query.sort),
            stock: first(query.stock),
          }}
          empty={t.noProductsInCategory}
        />
      </CatalogLayout>
    </main>
  );
}

export function CategoryScreen(props: CategoryScreenProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
