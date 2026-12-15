import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getProducts, getShop } from '@ecomshop/storefront/api';
import {
  Pagination,
  ProductGrid,
  ProductGridSkeleton,
} from '@ecomshop/storefront/components';
import { MESSAGES, type Locale } from '@ecomshop/storefront/i18n';
import { parsePage } from '@ecomshop/storefront/paging';
import { currentLocale } from './locale';

const PAGE_SIZE = 24;

export default async function HomePage({ searchParams }: PageProps<'/[lang]'>) {
  const lang = await currentLocale();
  const t = MESSAGES[lang];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t.allProducts}</h1>
      <Suspense fallback={<ProductGridSkeleton />}>
        <Products locale={lang} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Products({
  locale,
  searchParams,
}: {
  locale: Locale;
  searchParams: PageProps<'/[lang]'>['searchParams'];
}) {
  const t = MESSAGES[locale];
  const page = parsePage((await searchParams).page);
  if (page === null) notFound();
  const [shop, products] = await Promise.all([
    getShop(),
    getProducts(page, PAGE_SIZE, locale),
  ]);
  const pages = Math.max(1, Math.ceil(products.total / PAGE_SIZE));
  if (page > pages) notFound();
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        {t.productCount(products.total)}
      </p>
      <ProductGrid
        products={products.items}
        hrefFor={(product) => `/${locale}/products/${product.id}`}
        locale={locale}
        pricesIncludeVat={shop.pricesIncludeVat}
      />
      <Pagination
        page={page}
        pages={pages}
        hrefFor={(n) => (n === 1 ? `/${locale}` : `/${locale}?page=${n}`)}
        locale={locale}
      />
    </div>
  );
}
