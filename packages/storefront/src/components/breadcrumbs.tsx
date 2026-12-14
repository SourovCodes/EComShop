import Link from 'next/link';
import type { PageContext } from '../lib/page';

function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-4 shrink-0 ${className}`}
    >
      <path d="m8 5 5 5-5 5" />
    </svg>
  );
}

/**
 * The way here from the start page; the last one is this page. On phones
 * only a link one step back, which is what a thumb needs there.
 */
export function Breadcrumbs({
  context: { language, t },
  items,
}: {
  context: Pick<PageContext, 'language' | 't'>;
  items: { name: string; href?: string }[];
}) {
  const start = { name: t.start, href: `/${language}` };
  const back = [start, ...items].filter((item) => item.href).at(-1) ?? start;
  return (
    <nav aria-label={t.breadcrumbs} className="text-muted mb-4 text-sm md:mb-6">
      <Link
        href={back.href ?? start.href}
        className="hover:text-heading inline-flex items-center gap-1 py-1 font-medium md:hidden"
      >
        <Chevron className="rotate-180" />
        {back.name}
      </Link>
      <ol className="hidden flex-wrap items-center gap-x-1 gap-y-1 md:flex">
        <li>
          <Link href={start.href} className="hover:text-heading">
            {start.name}
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.href ?? item.name} className="flex items-center gap-1">
            <Chevron className="text-line" />
            {item.href ? (
              <Link href={item.href} className="hover:text-heading">
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="text-heading font-medium">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
