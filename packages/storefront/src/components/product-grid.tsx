import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { Card, CardContent } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { ProductCard } from './product-card';

const GRID = 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4';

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
      <p className="py-16 text-center text-muted-foreground">
        {MESSAGES[locale].noProducts}
      </p>
    );
  }
  return (
    <ul className={GRID}>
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

/** Cards in the grid's shape, while products load. */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul aria-hidden className={GRID}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <Card className="pt-0">
            <Skeleton className="aspect-square rounded-none" />
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-1/3" />
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
