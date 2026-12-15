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
import { buttonVariants } from '@ecomshop/storefront/ui/button';
import { Card, CardContent } from '@ecomshop/storefront/ui/card';
import { Skeleton } from '@ecomshop/storefront/ui/skeleton';
import { currentLocale } from '../../locale';

export default async function ProductPage({
  params,
}: PageProps<'/[lang]/products/[id]'>) {
  const lang = await currentLocale();
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/${lang}`}
        className={buttonVariants({
          variant: 'ghost',
          className: 'self-start',
        })}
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
    <div aria-hidden className="grid gap-8 md:grid-cols-2">
      <Skeleton className="aspect-square rounded-xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-24" />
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
  const [shop, product] = await Promise.all([
    getShop(),
    getProduct(id, locale),
  ]);
  if (!product) notFound();
  return (
    <article className="flex flex-col gap-10">
      <div className="grid gap-8 md:grid-cols-2">
        <ProductGallery
          key={product.id}
          images={product.images}
          name={product.name}
          noImage={t.noImage}
        />
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            {product.manufacturerName && (
              <p className="text-sm text-muted-foreground">
                {product.manufacturerName}
              </p>
            )}
            <h1 className="text-2xl font-semibold">{product.name}</h1>
            <p className="text-sm text-muted-foreground">
              {t.sku}: {product.sku}
            </p>
          </div>
          <Card>
            <CardContent className="flex flex-col items-start gap-2">
              <Price
                price={product.price}
                locale={locale}
                pricesIncludeVat={shop.pricesIncludeVat}
                size="lg"
              />
              <StockBadge inStock={product.inStock} locale={locale} />
            </CardContent>
          </Card>
          <RichText html={product.shortDescription} />
        </div>
      </div>
      {product.longDescription && (
        <section className="flex max-w-3xl flex-col gap-3">
          <h2 className="text-lg font-semibold">{t.description}</h2>
          <RichText html={product.longDescription} />
        </section>
      )}
    </article>
  );
}
