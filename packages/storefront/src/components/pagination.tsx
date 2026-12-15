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
  return (
    <nav aria-label={t.pageOf(page, pages)}>
      {page > 1 && (
        <Link href={hrefFor(page - 1)} rel="prev">
          ← {t.previous}
        </Link>
      )}{' '}
      {t.pageOf(page, pages)}{' '}
      {page < pages && (
        <Link href={hrefFor(page + 1)} rel="next">
          {t.next} →
        </Link>
      )}
    </nav>
  );
}
