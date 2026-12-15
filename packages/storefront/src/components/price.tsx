import { cn } from 'cn';
import { formatPrice } from '../format';
import { MESSAGES, type Locale } from '../i18n';

/** A price in CHF with "incl./excl. VAT", or "price on request" without one. */
export function Price({
  price,
  locale,
  pricesIncludeVat,
  size = 'default',
}: {
  price: number | null;
  locale: Locale;
  pricesIncludeVat: boolean;
  size?: 'default' | 'lg';
}) {
  const t = MESSAGES[locale];
  if (price === null) {
    return <p className="text-sm text-muted-foreground">{t.priceNotSet}</p>;
  }
  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5">
      <span
        className={cn(
          'font-semibold',
          size === 'lg' ? 'text-2xl' : 'text-base',
        )}
      >
        {formatPrice(price, locale)}
      </span>
      <span className="text-xs text-muted-foreground">
        {pricesIncludeVat ? t.inclVat : t.exclVat}
      </span>
    </p>
  );
}
