import Link from 'next/link';
import type { PageContext } from '@/lib/page';

/** The way here from the start page; the last one is this page. */
export function Breadcrumbs({
  context: { language, t },
  items,
}: {
  context: PageContext;
  items: { name: string; href?: string }[];
}) {
  return (
    <nav aria-label={t.breadcrumbs} className="mb-4 text-sm text-neutral-500">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href={`/${language}`} className="hover:text-neutral-950">
            {t.start}
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.href ?? item.name} className="flex items-center gap-2">
            <span aria-hidden>/</span>
            {item.href ? (
              <Link href={item.href} className="hover:text-neutral-950">
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="text-neutral-950">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
