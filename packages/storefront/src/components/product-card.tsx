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
    <p className={`flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
      <span
        className={`font-heading text-heading font-bold tracking-tight tabular-nums ${size === 'lg' ? 'text-3xl' : 'text-[15px]'}`}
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
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${inStock ? 'text-success' : 'text-muted'}`}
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
        className="group rounded-card ring-line hover:shadow-card flex h-full flex-col bg-white p-2 ring-1 transition-shadow sm:p-2.5"
      >
        <div className="bg-surface relative aspect-square overflow-hidden rounded-[calc(var(--radius-card)-6px)]">
          {product.thumbnailUrl && (
            // Already a small WebP: shown as it is. Multiply sets white
            // product shots on the soft background.
            <Image
              src={product.thumbnailUrl}
              alt=""
              fill
              unoptimized
              sizes="320px"
              className="object-contain p-3 mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.04]"
            />
          )}
          {!product.inStock && (
            <span className="text-muted absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold">
              {t.outOfStock}
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col px-1 pt-3 pb-1">
          {product.manufacturerName && (
            <p className="text-muted truncate text-[11px] font-semibold tracking-wider uppercase">
              {product.manufacturerName}
            </p>
          )}
          <h3 className="text-heading mt-1 line-clamp-2 min-h-[2.6em] text-sm leading-snug font-semibold">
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
