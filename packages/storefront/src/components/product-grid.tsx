import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { ProductCard } from './product-card';

/** The products of one page, as a list. */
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
  if (products.length === 0) return <p>{MESSAGES[locale].noProducts}</p>;
  return (
    <ul>
      {products.map((product) => (
        <li key={product.id}>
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
