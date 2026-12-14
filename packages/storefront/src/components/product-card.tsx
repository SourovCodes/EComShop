import Link from 'next/link';
import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { Price } from './price';
import { StockBadge } from './stock-badge';

/** A product in a grid: picture, title, price and stock; the whole card links. */
export function ProductCard({
  product,
  href,
  locale,
  pricesIncludeVat,
}: {
  product: StorefrontProductSummary;
  href: string;
  locale: Locale;
  pricesIncludeVat: boolean;
}) {
  return (
    <Link
      href={href}
      className="group flex w-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200 transition hover:-translate-y-0.5 hover:shadow-lg hover:ring-stone-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <div className="relative aspect-square bg-stone-50">
        {product.thumbnailUrl ? (
          // oxlint-disable-next-line nextjs/no-img-element -- images come from the API's media host, already sized
          <img
            src={product.thumbnailUrl}
            alt=""
            loading="lazy"
            className="size-full object-contain p-4 transition group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-sm text-stone-400">
            {MESSAGES[locale].noImage}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="line-clamp-2 text-sm font-medium text-stone-800 group-hover:text-brand">
          {product.name}
        </h2>
        <div className="mt-auto flex flex-col gap-1">
          <Price
            price={product.price}
            locale={locale}
            pricesIncludeVat={pricesIncludeVat}
          />
          <StockBadge inStock={product.inStock} locale={locale} />
        </div>
      </div>
    </Link>
  );
}
