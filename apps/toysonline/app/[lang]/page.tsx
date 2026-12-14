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
import { TEXTS } from './texts';

const PAGE_SIZE = 24;

export default async function HomePage({ searchParams }: PageProps<'/[lang]'>) {
  const lang = await currentLocale();
  const texts = TEXTS[lang];
  return (
    <>
      <section className="border-b border-stone-200/70 bg-gradient-to-br from-amber-100 via-cream to-rose-100">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
          <h1 className="max-w-xl text-3xl font-extrabold tracking-tight text-stone-900 sm:text-5xl">
            {texts.heroTitle}
          </h1>
          <p className="mt-3 max-w-xl text-base text-stone-600 sm:text-lg">
            {texts.heroText}
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Suspense fallback={<ProductsFallback locale={lang} />}>
          <Products locale={lang} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

function ProductsFallback({ locale }: { locale: Locale }) {
  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-xl font-bold">{MESSAGES[locale].allProducts}</h2>
      <ProductGridSkeleton />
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
    getProducts(page, PAGE_SIZE),
  ]);
  const pages = Math.max(1, Math.ceil(products.total / PAGE_SIZE));
  if (page > pages) notFound();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-bold">{t.allProducts}</h2>
        <span className="text-sm text-stone-500">
          {t.productCount(products.total)}
        </span>
      </div>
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
