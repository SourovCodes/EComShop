import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { StorefrontProduct } from '@ecomshop/shared';
import { Suspense, type ReactNode } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { Gallery } from '../components/gallery';
import { PageSkeleton } from '../components/page-skeleton';
import { Price, ProductRail, Stock } from '../components/product-card';
import { SectionHeader } from '../components/section-header';
import { getCategories, getProduct, getProducts } from '../lib/api';
import { categoryTree } from '../lib/categories';
import { pageContext, pageTitle, type PageContext } from '../lib/page';

// One product, by its SKU: /<language>/p/<sku>

export type ProductScreenProps = {
  shopKey: string;
  params: Promise<{ lang: string; sku: string }>;
  /** The shop's buttons under the price (e.g. ask about it), per product. */
  actions?: (product: StorefrontProduct, context: PageContext) => ReactNode;
  /** The shop's own words under the short description (e.g. why buy here). */
  aside?: (product: StorefrontProduct, context: PageContext) => ReactNode;
};

export async function productMetadata(
  shopKey: string,
  params: ProductScreenProps['params'],
): Promise<Metadata> {
  const product = await pageContext(shopKey, params)
    .then(async ({ shop, language }) =>
      getProduct(shop.id, (await params).sku, language),
    )
    .catch(() => null);
  return pageTitle(shopKey, params, product?.name);
}

async function Content({
  shopKey,
  params,
  actions,
  aside,
}: ProductScreenProps) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const { sku } = await params;
  const [product, categories] = await Promise.all([
    getProduct(shop.id, sku, language),
    getCategories(shop.id, language),
  ]);
  if (!product) notFound();
  // A few more of the same brand, to keep looking around.
  const related = product.manufacturerId
    ? ((
        await getProducts(shop.id, language, {
          manufacturer: product.manufacturerId,
          limit: 11,
        })
      )?.items
        .filter((other) => other.id !== product.id)
        .slice(0, 10) ?? [])
    : [];
  // The way here: its deepest category in this shop.
  const { byId } = categoryTree(categories, language);
  const trail =
    product.categoryIds
      .map((id) => byId.get(id)?.trail ?? [])
      .toSorted((a, b) => b.length - a.length)[0] ?? [];
  const details = [
    [t.sku, product.sku],
    [t.manufacturer, product.manufacturerName],
    [t.mpn, product.mpn],
    [t.ean, product.ean],
    [
      t.quantityStep,
      product.quantityStep && product.quantityStep > 1
        ? String(product.quantityStep)
        : null,
    ],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const brandHref = product.manufacturerId
    ? `/${language}/brands/${product.manufacturerId}`
    : null;
  const section =
    'group rounded-card ring-line bg-white ring-1 [&_summary::-webkit-details-marker]:hidden';
  const summary =
    'text-heading flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold';
  const chevron = (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-muted size-5 shrink-0 transition-transform group-open:rotate-180"
    >
      <path d="m5 8 5 5 5-5" />
    </svg>
  );
  return (
    <main>
      <Breadcrumbs
        context={context}
        items={[
          ...trail.map((step) => ({ name: step.name, href: step.href })),
          { name: product.name },
        ]}
      />
      <div className="grid gap-6 md:grid-cols-2 md:gap-10 lg:gap-14">
        <div className="md:sticky md:top-32 md:self-start">
          <Gallery
            images={product.images}
            name={product.name}
            showLabel={t.showImage(0).replace('0', '{n}')}
          />
        </div>
        <div className="min-w-0">
          {brandHref && product.manufacturerName && (
            <Link
              href={brandHref}
              className="ring-line hover:ring-heading mb-3 inline-flex items-center gap-2 rounded-full bg-white py-1 pr-3.5 pl-1 text-sm font-medium ring-1"
            >
              {product.manufacturerLogo ? (
                // Already a small WebP: shown as it is.
                <Image
                  src={product.manufacturerLogo.url}
                  alt=""
                  width={product.manufacturerLogo.width}
                  height={product.manufacturerLogo.height}
                  unoptimized
                  className="h-6 w-auto max-w-16 rounded-full object-contain"
                />
              ) : (
                <span
                  aria-hidden
                  className="bg-surface text-heading flex size-6 items-center justify-center rounded-full text-xs font-bold"
                >
                  {product.manufacturerName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-heading">{product.manufacturerName}</span>
            </Link>
          )}
          <h1 className="font-heading text-heading text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            {product.name}
          </h1>
          <p className="text-muted mt-2 text-sm">
            {t.sku} {product.sku}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Price context={context} price={product.price} size="lg" />
            <Stock inStock={product.inStock} t={t} />
          </div>
          {product.minQuantity && product.minQuantity > 1 && (
            <p className="text-muted mt-2 text-sm">
              {t.minQuantity}: {product.minQuantity}
            </p>
          )}
          {actions && <div className="mt-6">{actions(product, context)}</div>}
          {product.shortDescription && (
            <div
              className="rich text-body mt-6 text-[15px]"
              // Cleaned by the API when saved: shown as stored.
              dangerouslySetInnerHTML={{ __html: product.shortDescription }}
            />
          )}
          {aside && <div className="mt-6">{aside(product, context)}</div>}
        </div>
      </div>
      <div className="mt-10 max-w-3xl space-y-3">
        {product.longDescription && (
          <details open className={section}>
            <summary className={summary}>
              {t.description}
              {chevron}
            </summary>
            <div
              className="rich border-line border-t px-5 py-4 text-[15px]"
              dangerouslySetInnerHTML={{ __html: product.longDescription }}
            />
          </details>
        )}
        <details open={!product.longDescription} className={section}>
          <summary className={summary}>
            {t.details}
            {chevron}
          </summary>
          <dl className="border-line divide-line divide-y border-t px-5 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-6 py-3">
                <dt className="text-muted">{label}</dt>
                <dd className="text-heading text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
      {related.length > 0 && product.manufacturerName && (
        <section className="mt-12">
          <SectionHeader
            title={t.moreFrom(product.manufacturerName)}
            link={brandHref ? { href: brandHref, label: t.seeAll } : undefined}
          />
          <ProductRail context={context} products={related} />
        </section>
      )}
    </main>
  );
}

export function ProductScreen(props: ProductScreenProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
