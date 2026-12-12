import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CategoryCards } from '@/components/category-cards';
import { ProductGrid } from '@/components/product-card';
import { getCategories, getProducts } from '@/lib/api';
import { categoryTree } from '@/lib/categories';
import { pageContext, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[lang]/[shop]'>): Promise<Metadata> {
  return pageTitle(params);
}

async function HomePageContent({ params }: PageProps<'/[lang]/[shop]'>) {
  const context = await pageContext(params);
  const { shop, language, t } = context;
  const [categories, products] = await Promise.all([
    getCategories(shop.id, language),
    getProducts(shop.id, language, { limit: 8 }),
  ]);
  const { roots } = categoryTree(categories, language);
  return (
    <main className="space-y-12">
      <h1 className="text-3xl font-semibold tracking-tight">{shop.name}</h1>
      {roots.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">{t.categories}</h2>
          <CategoryCards categories={roots} />
        </section>
      )}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">{t.products}</h2>
          {products && products.total > products.items.length && (
            <Link
              href={`/${language}/products`}
              className="text-sm underline-offset-4 hover:underline"
            >
              {t.allNProducts(products.total)}
            </Link>
          )}
        </div>
        {products && products.items.length > 0 ? (
          <ProductGrid context={context} products={products.items} />
        ) : (
          <p className="py-12 text-center text-neutral-500">
            {t.noProductsInShop}
          </p>
        )}
      </section>
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function HomePage(props: PageProps<'/[lang]/[shop]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomePageContent {...props} />
    </Suspense>
  );
}
