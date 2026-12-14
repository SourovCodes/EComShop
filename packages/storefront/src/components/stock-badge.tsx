import { MESSAGES, type Locale } from '../i18n';

export function StockBadge({
  inStock,
  locale,
}: {
  inStock: boolean;
  locale: Locale;
}) {
  const t = MESSAGES[locale];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${inStock ? 'text-emerald-700' : 'text-stone-500'}`}
    >
      <span
        aria-hidden
        className={`size-2 rounded-full ${inStock ? 'bg-emerald-500' : 'bg-stone-300'}`}
      />
      {inStock ? t.inStock : t.outOfStock}
    </span>
  );
}
