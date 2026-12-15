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
  const t = MESSAGES[lang];
  return (
    <>
      <p>
        <Link href={`/${lang}`}>← {t.backToProducts}</Link>
      </p>
      <Suspense fallback={<p>{t.loading}</p>}>
        <ProductDetails locale={lang} params={params} />
      </Suspense>
    </>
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
  if (!product) notFound();
  return (
    <article>
      <h1>{product.name}</h1>
      {product.manufacturerName && <p>{product.manufacturerName}</p>}
      <p>
        {t.sku}: {product.sku}
      </p>
      <ProductGallery
        images={product.images}
        name={product.name}
        noImage={t.noImage}
      />
      <Price
        price={product.price}
        locale={locale}
        pricesIncludeVat={shop.pricesIncludeVat}
      />
      <StockBadge inStock={product.inStock} locale={locale} />
      <RichText html={product.shortDescription} />
      {product.longDescription && (
        <section>
          <h2>{t.description}</h2>
          <RichText html={product.longDescription} />
        </section>
      )}
    </article>
  );
}
