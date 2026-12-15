import Link from 'next/link';
import type { StorefrontProductSummary } from '@ecomshop/shared';
import { MESSAGES, type Locale } from '../i18n';
import { Card, CardContent } from '../ui/card';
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
      className="flex w-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="w-full pt-0 transition-shadow hover:shadow-md">
        <div className="aspect-square overflow-hidden bg-muted/50">
          {product.thumbnailUrl ? (
            // oxlint-disable-next-line nextjs/no-img-element -- images come from the API's media host, already sized
            <img
              src={product.thumbnailUrl}
              alt=""
              loading="lazy"
              className="size-full object-contain p-4"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
              {MESSAGES[locale].noImage}
            </div>
          )}
        </div>
        <CardContent className="flex flex-1 flex-col gap-2">
          <h2 className="line-clamp-2 text-sm leading-snug font-medium">
            {product.name}
          </h2>
          <div className="mt-auto flex flex-col items-start gap-1.5">
            <Price
              price={product.price}
              locale={locale}
              pricesIncludeVat={pricesIncludeVat}
            />
            <StockBadge inStock={product.inStock} locale={locale} />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
