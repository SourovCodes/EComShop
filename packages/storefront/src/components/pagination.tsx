import Link from 'next/link';
import { MESSAGES, type Locale } from '../i18n';

/** Previous / next with "page 2 of 9"; hidden with a single page. */
export function Pagination({
  page,
  pages,
  hrefFor,
  locale,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
  locale: Locale;
}) {
  if (pages <= 1) return null;
  const t = MESSAGES[locale];
  const button =
    'rounded-full px-4 py-2 text-sm font-medium ring-1 ring-stone-300 transition hover:bg-stone-100';
  const disabled =
    'rounded-full px-4 py-2 text-sm font-medium text-stone-300 ring-1 ring-stone-200';
  return (
    <nav
      aria-label={t.pageOf(page, pages)}
      className="flex items-center justify-between gap-4"
    >
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={button} rel="prev">
          ← {t.previous}
        </Link>
      ) : (
        <span className={disabled}>← {t.previous}</span>
      )}
      <span className="text-sm text-stone-500">{t.pageOf(page, pages)}</span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className={button} rel="next">
          {t.next} →
        </Link>
      ) : (
        <span className={disabled}>{t.next} →</span>
      )}
    </nav>
  );
}
