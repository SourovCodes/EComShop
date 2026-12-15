import { MESSAGES, type Locale } from '../i18n';
import { Badge } from '../ui/badge';

/** "In stock" or "out of stock". */
export function StockBadge({
  inStock,
  locale,
}: {
  inStock: boolean;
  locale: Locale;
}) {
  const t = MESSAGES[locale];
  return (
    <Badge variant={inStock ? 'secondary' : 'outline'}>
      {inStock ? t.inStock : t.outOfStock}
    </Badge>
  );
}
