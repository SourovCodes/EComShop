import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CategoryCards } from '@/components/category-cards';
import { ProductGrid } from '@/components/product-card';
import { getCategories, getProducts } from '@/lib/api';
import { categoryTree } from '@/lib/categories';
import { pageShop, pageTitle } from '@/lib/page';

export function generateMetadata({
  params,
}: PageProps<'/[shop]'>): Promise<Metadata> {
  return pageTitle(params);
}

async function HomePageContent({ params }: PageProps<'/[shop]'>) {
  const shop = await pageShop(params);
  const [categories, products] = await Promise.all([
    getCategories(shop.id),
    getProducts(shop.id, { limit: 8 }),
  ]);
  const { roots } = categoryTree(categories);
  return (
    <main className="space-y-12">
      <h1 className="text-3xl font-semibold tracking-tight">{shop.name}</h1>
      {roots.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Kategorien</h2>
          <CategoryCards categories={roots} />
        </section>
      )}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Produkte</h2>
          {products && products.total > products.items.length && (
            <Link
              href="/products"
              className="text-sm underline-offset-4 hover:underline"
            >
              Alle {products.total} Produkte
            </Link>
          )}
        </div>
        {products && products.items.length > 0 ? (
          <ProductGrid shop={shop} products={products.items} />
        ) : (
          <p className="py-12 text-center text-neutral-500">
            Dieser Shop hat noch keine Produkte.
          </p>
        )}
      </section>
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function HomePage(props: PageProps<'/[shop]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomePageContent {...props} />
    </Suspense>
  );
}
