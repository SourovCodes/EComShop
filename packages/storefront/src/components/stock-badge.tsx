import { MESSAGES, type Locale } from '../i18n';

/** "In stock" or "out of stock". */
export function StockBadge({
  inStock,
  locale,
}: {
  inStock: boolean;
  locale: Locale;
}) {
  const t = MESSAGES[locale];
  return <p>{inStock ? t.inStock : t.outOfStock}</p>;
}
