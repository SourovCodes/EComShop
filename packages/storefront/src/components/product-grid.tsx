import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { ProductCard } from './product-card';

/** Two columns on phones, up to four on wide screens. */
export function ProductGrid({
  products,
  hrefFor,
  locale,
  pricesIncludeVat,
}: {
  products: StorefrontProductSummary[];
  hrefFor: (product: StorefrontProductSummary) => string;
  locale: Locale;
  pricesIncludeVat: boolean;
}) {
  if (products.length === 0) {
    return (
      <p className="py-16 text-center text-stone-500">
        {MESSAGES[locale].noProducts}
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.id} className="flex">
          <ProductCard
            product={product}
            href={hrefFor(product)}
            locale={locale}
            pricesIncludeVat={pricesIncludeVat}
          />
        </li>
      ))}
    </ul>
  );
}

/** Grey cards in the grid's shape, while products load. */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul
      aria-hidden
      className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4"
    >
      {Array.from({ length: count }, (_, index) => (
        <li
          key={index}
          className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200"
        >
          <div className="aspect-square animate-pulse bg-stone-100" />
          <div className="flex flex-col gap-2 p-4">
            <div className="h-4 w-4/5 animate-pulse rounded bg-stone-100" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-stone-100" />
          </div>
        </li>
      ))}
    </ul>
  );
}
