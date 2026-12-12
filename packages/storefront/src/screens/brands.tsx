import type { StorefrontManufacturer } from '@ecomshop/shared';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CatalogLayout } from '../components/catalog-layout';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { first, ProductListing } from '../components/product-listing';
import { getManufacturers } from '../lib/api';
import { pageContext, pageTitle } from '../lib/page';
import type { ScreenProps } from './products';

// The shop's brands (the manufacturers of its products): /<language>/brands
// lists them, /<language>/brands/<id> shows one brand's products.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function brandsMetadata(
  shopKey: string,
  params: ScreenProps['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.brands);
}

function BrandCard({
  brand,
  href,
  count,
}: {
  brand: StorefrontManufacturer;
  href: string;
  count: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group rounded-card ring-line hover:shadow-card flex h-full flex-col bg-white p-2 ring-1 transition-shadow"
      >
        <div className="bg-surface flex aspect-[3/2] items-center justify-center rounded-[calc(var(--radius-card)-6px)] p-4">
          {brand.logo ? (
            // Already a small WebP: shown as it is.
            <Image
              src={brand.logo.url}
              alt=""
              width={brand.logo.width}
              height={brand.logo.height}
              unoptimized
              className="max-h-full w-auto max-w-full object-contain mix-blend-multiply"
            />
          ) : (
            <span
              aria-hidden
              className="font-heading text-heading/70 text-3xl font-bold"
            >
              {brand.name.slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="px-1 pt-2.5 pb-1">
          <h2 className="text-heading truncate text-sm font-semibold">
            {brand.name}
          </h2>
          <p className="text-muted text-xs">{count}</p>
        </div>
      </Link>
    </li>
  );
}

async function BrandsContent({
  shopKey,
  params,
  title,
  intro,
}: ScreenProps & BrandsExtras) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const brands = await getManufacturers(shop.id);
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: t.brands }]} />
      <PageTitle>{title ?? t.brands}</PageTitle>
      {intro && <div className="text-body mb-8 max-w-3xl">{intro}</div>}
      {brands.length === 0 ? (
        <p className="text-muted rounded-card bg-surface px-6 py-16 text-center">
          {t.noBrands}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {brands.map((brand) => (
            <BrandCard
              key={brand.id}
              brand={brand}
              href={`/${language}/brands/${brand.id}`}
              count={t.productCount(brand.productCount)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}

type BrandsExtras = {
  /** The shop's own heading and words above the list, if it has any. */
  title?: string;
  intro?: ReactNode;
};

export function BrandsScreen(props: ScreenProps & BrandsExtras) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BrandsContent {...props} />
    </Suspense>
  );
}

export type BrandScreenProps = {
  shopKey: string;
  params: Promise<{ lang: string; id: string }>;
  searchParams: ScreenProps['searchParams'];
};

/** The brand an id names, if the shop has products of it. */
async function findBrand(shopKey: string, params: BrandScreenProps['params']) {
  const { shop } = await pageContext(shopKey, params);
  const { id } = await params;
  if (!UUID.test(id)) return undefined;
  const brands = await getManufacturers(shop.id);
  return brands.find((brand) => brand.id === id.toLowerCase());
}

export async function brandMetadata(
  shopKey: string,
  params: BrandScreenProps['params'],
): Promise<Metadata> {
  const brand = await findBrand(shopKey, params).catch(() => undefined);
  return pageTitle(shopKey, params, brand?.name);
}

async function BrandContent({
  shopKey,
  params,
  searchParams,
}: BrandScreenProps) {
  const context = await pageContext(shopKey, params);
  const { language, t } = context;
  const brand = await findBrand(shopKey, params);
  if (!brand) notFound();
  const query = await searchParams;
  return (
    <main>
      <Breadcrumbs
        context={context}
        items={[
          { name: t.brands, href: `/${language}/brands` },
          { name: brand.name },
        ]}
      />
      <CatalogLayout context={context}>
        <div className="mb-5 flex items-center gap-4 md:mb-6">
          {brand.logo && (
            <span className="ring-line flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white p-2 ring-1">
              <Image
                src={brand.logo.url}
                alt=""
                width={brand.logo.width}
                height={brand.logo.height}
                unoptimized
                className="max-h-full w-auto object-contain"
              />
            </span>
          )}
          <div className="[&>div]:mb-0">
            <PageTitle>{brand.name}</PageTitle>
          </div>
        </div>
        <ProductListing
          context={context}
          path={`/${language}/brands/${brand.id}`}
          manufacturer={brand.id}
          params={{
            page: first(query.page),
            sort: first(query.sort),
            stock: first(query.stock),
          }}
          empty={t.noProductsOfBrand}
        />
      </CatalogLayout>
    </main>
  );
}

export function BrandScreen(props: BrandScreenProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BrandContent {...props} />
    </Suspense>
  );
}
