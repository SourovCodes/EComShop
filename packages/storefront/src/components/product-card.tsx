import type { StorefrontProductListItem } from '@ecomshop/shared';
import Image from 'next/image';
import Link from 'next/link';
import type { Texts } from '../lib/i18n';
import { formatPrice } from '../lib/format';
import type { PageContext } from '../lib/page';

// Colours, fonts and corners come from each shop's theme (its globals.css):
// heading, body, muted, primary, line, surface; rounded-card and
// rounded-control; font-heading.

/** The price, or why there is none; nothing where prices aren't shown. */
export function Price({
  context: { shop, language, t },
  price,
  size = 'sm',
  className = '',
}: {
  context: PageContext;
  price: number | null;
  /** `lg` on a product's own page. */
  size?: 'sm' | 'lg';
  className?: string;
}) {
  if (!shop.pricesShown) return null;
  if (price === null) {
    return (
      <p className={`text-muted text-sm ${className}`}>{t.priceOnRequest}</p>
    );
  }
  return (
    <p
      // In a card the note sits under the price, so every card reads alike.
      className={`flex ${size === 'lg' ? 'flex-wrap items-baseline gap-x-1.5' : 'flex-col'} ${className}`}
    >
      <span
        className={`font-heading text-heading font-semibold tabular-nums ${size === 'lg' ? 'text-4xl' : 'text-lg'}`}
      >
        {formatPrice(price, language)}
      </span>
      <span
        className={`text-muted ${size === 'lg' ? 'text-sm' : 'text-[11px]'}`}
      >
        {t.vat(shop.pricesIncludeVat)}
      </span>
    </p>
  );
}

export function Stock({ inStock, t }: { inStock: boolean; t: Texts }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-bold ${inStock ? 'text-success' : 'text-muted'}`}
    >
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${inStock ? 'bg-success' : 'bg-muted/50'}`}
      />
      {inStock ? t.inStock : t.outOfStock}
    </span>
  );
}

export function ProductCard({
  context,
  product,
  className = '',
}: {
  context: PageContext;
  product: StorefrontProductListItem;
  /** On the list item, e.g. its width in a row that scrolls sideways. */
  className?: string;
}) {
  const { t } = context;
  return (
    <li className={`min-w-0 ${className}`}>
      <Link
        href={`/${context.language}/p/${product.sku}`}
        className="group rounded-card border-line hover:shadow-card flex h-full flex-col border-2 bg-white p-2 transition-[box-shadow,transform] duration-200 hover:-translate-y-1 active:scale-[0.98] sm:p-2.5"
      >
        <div className="relative aspect-square overflow-hidden rounded-[calc(var(--radius-card)-8px)] bg-white">
          {product.thumbnailUrl && (
            // Already a small WebP: shown as it is.
            <Image
              src={product.thumbnailUrl}
              alt=""
              fill
              unoptimized
              sizes="320px"
              className="object-contain p-2 transition-transform duration-300 group-hover:scale-[1.05]"
            />
          )}
          {!product.inStock && (
            <span className="bg-surface text-heading absolute top-2 left-2 rounded-full px-2.5 py-1 text-[11px] font-bold">
              {t.outOfStock}
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col px-1 pt-3 pb-1">
          {product.manufacturerName && (
            <p className="text-muted truncate text-[11px] font-bold tracking-wider uppercase">
              {product.manufacturerName}
            </p>
          )}
          <h3 className="text-heading mt-1 line-clamp-2 min-h-[2.6em] text-[15px] leading-snug font-bold">
            {product.name}
          </h3>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-3">
            <Price context={context} price={product.price} />
            {product.inStock && <Stock inStock t={t} />}
          </div>
        </div>
      </Link>
    </li>
  );
}

export function ProductGrid({
  context,
  products,
  wide = false,
}: {
  context: PageContext;
  products: StorefrontProductListItem[];
  /** Four in a row on large screens (a page without a side column). */
  wide?: boolean;
}) {
  return (
    <ul
      className={`grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 ${wide ? 'lg:grid-cols-4' : 'xl:grid-cols-4'}`}
    >
      {products.map((product) => (
        <ProductCard key={product.id} context={context} product={product} />
      ))}
    </ul>
  );
}

/**
 * Products in a row that scrolls sideways on phones and tablets (CSS only,
 * snapping to each card) and becomes a grid of five on large screens.
 */
export function ProductRail({
  context,
  products,
}: {
  context: PageContext;
  products: StorefrontProductListItem[];
}) {
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          context={context}
          product={product}
          className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-auto"
        />
      ))}
    </ul>
  );
}
