import Link from 'next/link';
import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { Price } from './price';
import { StockBadge } from './stock-badge';

/** A product in a list: picture, title (linked), price and stock. */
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
    <article>
      {product.thumbnailUrl ? (
        // oxlint-disable-next-line nextjs/no-img-element -- images come from the API's media host, already sized
        <img src={product.thumbnailUrl} alt="" loading="lazy" width={160} />
      ) : (
        <p>{MESSAGES[locale].noImage}</p>
      )}
      <h2>
        <Link href={href}>{product.name}</Link>
      </h2>
      <Price
        price={product.price}
        locale={locale}
        pricesIncludeVat={pricesIncludeVat}
      />
      <StockBadge inStock={product.inStock} locale={locale} />
    </article>
  );
}
