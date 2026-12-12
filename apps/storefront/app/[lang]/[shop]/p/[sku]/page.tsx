import { Suspense } from 'react';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Gallery } from '@/components/gallery';
import { Price, Stock } from '@/components/product-card';
import { getCategories, getProduct } from '@/lib/api';
import { categoryTree } from '@/lib/categories';
import { pageContext, pageTitle } from '@/lib/page';

type Props = PageProps<'/[lang]/[shop]/p/[sku]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, shop, sku } = await params;
  const product = await getProduct(shop, sku, lang).catch(() => null);
  return pageTitle(params, product?.name);
}

async function ProductPageContent({ params }: Props) {
  const context = await pageContext(params);
  const { shop, language, t } = context;
  const { sku } = await params;
  const [product, categories] = await Promise.all([
    getProduct(shop.id, sku, language),
    getCategories(shop.id, language),
  ]);
  if (!product) notFound();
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
      t.minQuantity,
      product.minQuantity && product.minQuantity > 1
        ? String(product.minQuantity)
        : null,
    ],
    [
      t.quantityStep,
      product.quantityStep && product.quantityStep > 1
        ? String(product.quantityStep)
        : null,
    ],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  return (
    <main>
      <Breadcrumbs
        context={context}
        items={[
          ...trail.map((step) => ({ name: step.name, href: step.href })),
          { name: product.name },
        ]}
      />
      <div className="grid gap-8 md:grid-cols-2">
        <Gallery
          images={product.images}
          name={product.name}
          showLabel={t.showImage(0).replace('0', '{n}')}
        />
        <div>
          {product.manufacturerLogo ? (
            // Already a small WebP: shown as it is. Its name is in the details.
            <Image
              src={product.manufacturerLogo.url}
              alt={product.manufacturerName ?? ''}
              width={product.manufacturerLogo.width}
              height={product.manufacturerLogo.height}
              unoptimized
              className="h-10 w-auto max-w-40 object-contain object-left"
            />
          ) : (
            product.manufacturerName && (
              <p className="text-sm text-neutral-500">
                {product.manufacturerName}
              </p>
            )
          )}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {product.name}
          </h1>
          <Price
            context={context}
            price={product.price}
            className="mt-4 text-2xl"
          />
          {shop.pricesShown && product.price !== null && (
            <p className="text-xs text-neutral-500">
              {t.vat(shop.pricesIncludeVat)}
            </p>
          )}
          <p className="mt-4">
            <Stock inStock={product.inStock} t={t} />
          </p>
          {product.shortDescription && (
            <div
              className="rich mt-6 text-sm text-neutral-700"
              // Cleaned by the API when saved: shown as stored.
              dangerouslySetInnerHTML={{ __html: product.shortDescription }}
            />
          )}
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-t border-neutral-200 pt-4 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-neutral-500">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {product.longDescription && (
        <section className="mt-12 max-w-3xl">
          <h2 className="mb-4 text-lg font-semibold">{t.description}</h2>
          <div
            className="rich text-neutral-800"
            dangerouslySetInnerHTML={{ __html: product.longDescription }}
          />
        </section>
      )}
    </main>
  );
}

// The page reads its address (which shop, which product), known only per
// request: the placeholder shows until that has loaded.
export default function ProductPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductPageContent {...props} />
    </Suspense>
  );
}
