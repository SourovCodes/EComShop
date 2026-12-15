import { formatPrice } from '../format';
import { MESSAGES, type Locale } from '../i18n';

/** A price in CHF with "incl./excl. VAT", or "price on request" without one. */
export function Price({
  price,
  locale,
  pricesIncludeVat,
}: {
  price: number | null;
  locale: Locale;
  pricesIncludeVat: boolean;
}) {
  const t = MESSAGES[locale];
  if (price === null) return <p>{t.priceNotSet}</p>;
  return (
    <p>
      {formatPrice(price, locale)} ({pricesIncludeVat ? t.inclVat : t.exclVat})
    </p>
  );
}
