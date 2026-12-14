'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * The account's pages: chips to swipe on a phone, a list beside the page
 * from lg. `exact` is for the overview, whose address starts the others'.
 */
export function AccountNav({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; exact?: boolean }[];
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="mb-6 lg:mb-0">
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:sticky lg:top-[calc(var(--header-height,7rem)+1rem)] lg:mx-0 lg:block lg:space-y-1 lg:px-0">
        {items.map((item) => {
          const current = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex items-center rounded-full px-4 py-2.5 text-sm font-bold whitespace-nowrap transition lg:flex lg:rounded-xl ${
                  current
                    ? 'bg-heading text-white'
                    : 'text-heading ring-line hover:ring-heading bg-white ring-1 lg:bg-transparent lg:ring-0 lg:hover:bg-white'
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
