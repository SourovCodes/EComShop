import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, getShop } from '@ecomshop/storefront/api';
import {
  Price,
  ProductGallery,
  RichText,
  StockBadge,
} from '@ecomshop/storefront/components';
import { MESSAGES, type Locale } from '@ecomshop/storefront/i18n';
import { currentLocale } from '../../locale';

export default async function ProductPage({
  params,
}: PageProps<'/[lang]/products/[id]'>) {
  const lang = await currentLocale();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <Link
        href={`/${lang}`}
        className="text-sm font-semibold text-stone-600 hover:text-brand"
      >
        ← {MESSAGES[lang].backToProducts}
      </Link>
      <Suspense fallback={<ProductFallback />}>
        <ProductDetails locale={lang} params={params} />
      </Suspense>
    </div>
  );
}

function ProductFallback() {
  return (
    <div aria-hidden className="mt-6 grid gap-8 md:grid-cols-2">
      <div className="aspect-square animate-pulse rounded-3xl bg-stone-100" />
      <div className="flex flex-col gap-4">
        <div className="h-8 w-3/4 animate-pulse rounded bg-stone-100" />
        <div className="h-8 w-1/3 animate-pulse rounded bg-stone-100" />
        <div className="h-24 animate-pulse rounded bg-stone-100" />
      </div>
    </div>
  );
}

async function ProductDetails({
  locale,
  params,
}: {
  locale: Locale;
  params: PageProps<'/[lang]/products/[id]'>['params'];
}) {
  const t = MESSAGES[locale];
  const { id } = await params;
  const [shop, product] = await Promise.all([getShop(), getProduct(id)]);
  if (!shop || !product) notFound();
  return (
    <article className="mt-6 flex flex-col gap-10">
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <ProductGallery
          images={product.images}
          name={product.name}
          noImage={t.noImage}
        />
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            {product.manufacturerName && (
              <p className="text-sm font-bold uppercase tracking-wide text-brand">
                {product.manufacturerName}
              </p>
            )}
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
              {product.name}
            </h1>
            <p className="text-sm text-stone-500">
              {t.sku}: {product.sku}
            </p>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
            <Price
              price={product.price}
              locale={locale}
              pricesIncludeVat={shop.pricesIncludeVat}
              size="lg"
            />
            <StockBadge inStock={product.inStock} locale={locale} />
          </div>
          <RichText html={product.shortDescription} />
        </div>
      </div>
      {product.longDescription && (
        <section className="max-w-3xl">
          <h2 className="mb-3 text-xl font-bold">{t.description}</h2>
          <RichText html={product.longDescription} />
        </section>
      )}
    </article>
  );
}
