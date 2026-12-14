import { formatPrice } from '../format';
import { MESSAGES, type Locale } from '../i18n';

/** A price in CHF with "incl./excl. VAT", or "price on request" without one. */
export function Price({
  price,
  locale,
  pricesIncludeVat,
  size = 'md',
}: {
  price: number | null;
  locale: Locale;
  pricesIncludeVat: boolean;
  size?: 'md' | 'lg';
}) {
  const t = MESSAGES[locale];
  if (price === null) {
    return <p className="text-sm text-stone-500">{t.priceNotSet}</p>;
  }
  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5">
      <span
        className={
          size === 'lg'
            ? 'text-3xl font-bold tracking-tight text-stone-900'
            : 'text-base font-bold text-stone-900'
        }
      >
        {formatPrice(price, locale)}
      </span>
      <span className="text-xs text-stone-500">
        {pricesIncludeVat ? t.inclVat : t.exclVat}
      </span>
    </p>
  );
}
