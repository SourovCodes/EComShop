import Link from 'next/link';
import { cn } from 'cn';
import { MESSAGES, type Locale } from '../i18n';
import { buttonVariants } from '../ui/button';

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
  const button = buttonVariants({ variant: 'outline' });
  // No page before the first or after the last: shown greyed out, as plain
  // text that doesn't react to clicks.
  const disabled = cn(button, 'pointer-events-none opacity-50');
  return (
    <nav
      aria-label={t.pageOf(page, pages)}
      className="flex items-center justify-between gap-4"
    >
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" className={button}>
          ← {t.previous}
        </Link>
      ) : (
        <span className={disabled}>← {t.previous}</span>
      )}
      <span className="text-sm text-muted-foreground">
        {t.pageOf(page, pages)}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} rel="next" className={button}>
          {t.next} →
        </Link>
      ) : (
        <span className={disabled}>{t.next} →</span>
      )}
    </nav>
  );
}
