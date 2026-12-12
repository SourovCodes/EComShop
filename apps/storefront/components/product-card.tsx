import type { StorefrontProductListItem } from '@ecomshop/shared';
import Image from 'next/image';
import Link from 'next/link';
import type { Texts } from '@/lib/i18n';
import { formatPrice } from '@/lib/format';
import type { PageContext } from '@/lib/page';

/** The price line, or why there is none; nothing where prices aren't shown. */
export function Price({
  context: { shop, language, t },
  price,
  className = '',
}: {
  context: PageContext;
  price: number | null;
  className?: string;
}) {
  if (!shop.pricesShown) return null;
  return (
    <p className={className}>
      {price === null ? (
        <span className="text-neutral-500">{t.priceOnRequest}</span>
      ) : (
        <span className="font-semibold">{formatPrice(price, language)}</span>
      )}
    </p>
  );
}

export function Stock({ inStock, t }: { inStock: boolean; t: Texts }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs ${inStock ? 'text-emerald-700' : 'text-neutral-500'}`}
    >
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${inStock ? 'bg-emerald-600' : 'bg-neutral-400'}`}
      />
      {inStock ? t.inStock : t.outOfStock}
    </span>
  );
}

export function ProductCard({
  context,
  product,
}: {
  context: PageContext;
  product: StorefrontProductListItem;
}) {
  return (
    <li>
      <Link
        href={`/${context.language}/p/${product.sku}`}
        className="group flex h-full flex-col rounded-lg border border-neutral-200 p-3 hover:border-neutral-400"
      >
        <div className="relative aspect-square overflow-hidden rounded-md bg-neutral-50">
          {product.thumbnailUrl && (
            // Already a small WebP: shown as it is.
            <Image
              src={product.thumbnailUrl}
              alt=""
              fill
              unoptimized
              sizes="320px"
              className="object-contain"
            />
          )}
        </div>
        <div className="mt-3 flex flex-1 flex-col gap-1">
          {product.manufacturerName && (
            <p className="text-xs text-neutral-500">
              {product.manufacturerName}
            </p>
          )}
          <h3 className="line-clamp-2 text-sm font-medium group-hover:underline">
            {product.name}
          </h3>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pt-2">
            <Price
              context={context}
              price={product.price}
              className="text-sm"
            />
            <Stock inStock={product.inStock} t={context.t} />
          </div>
        </div>
      </Link>
    </li>
  );
}

export function ProductGrid({
  context,
  products,
}: {
  context: PageContext;
  products: StorefrontProductListItem[];
}) {
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {products.map((product) => (
        <ProductCard key={product.id} context={context} product={product} />
      ))}
    </ul>
  );
}
