import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton } from '../components/page-skeleton';
import { first, ProductListing } from '../components/product-listing';
import { getCategories } from '../lib/api';
import { categoryTree } from '../lib/categories';
import { pageContext, pageTitle, type PageContext } from '../lib/page';

// A category, by its path of slugs: /<language>/c/<slugs…>. Its path,
// title and subcategories come from the CatalogFrame around it (the app's
// layout for these pages), which has them already; this is its products.

export type CategoryScreenProps = {
  shopKey: string;
  params: Promise<{ lang: string; slugs: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** The category a path of slugs names, if the shop shows it. */
async function findCategory({ shop, language }: PageContext, slugs: string[]) {
  const { byPath } = categoryTree(await getCategories(shop.id), language);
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
  const category = await findCategory(context, (await params).slugs);
  if (!category) notFound();
  const query = await searchParams;
  return (
    <ProductListing
      context={context}
      path={category.href}
      category={category.id}
      params={{
        page: first(query.page),
        sort: first(query.sort),
        stock: first(query.stock),
      }}
      empty={context.t.noProductsInCategory}
    />
  );
}

export function CategoryScreen(props: CategoryScreenProps) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
