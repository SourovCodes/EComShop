'use client';

import type { Language } from '@ecomshop/storefront/lib/i18n';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ChatIcon, GridIcon, HomeIcon, TagIcon } from './icons';

type Item = {
  href: string;
  label: string;
  icon: ReactNode;
  /** Whether the page shown belongs to it. */
  active: (path: string) => boolean;
};

/**
 * The tab bar at the bottom of phones and small tablets, where a thumb
 * reaches: start, categories, brands, contact. Hidden from md up, where
 * the header's menu does this.
 */
export function BottomNav({
  language,
  labels,
}: {
  language: Language;
  labels: {
    home: string;
    categories: string;
    brands: string;
    contact: string;
    menu: string;
  };
}) {
  const path = usePathname() ?? '';
  const base = `/${language}`;
  const items: Item[] = [
    {
      href: base,
      label: labels.home,
      icon: <HomeIcon className="size-6" />,
      active: (p) => p === base,
    },
    {
      href: `${base}/categories`,
      label: labels.categories,
      icon: <GridIcon className="size-6" />,
      active: (p) =>
        p.startsWith(`${base}/categories`) ||
        p.startsWith(`${base}/c/`) ||
        p.startsWith(`${base}/products`),
    },
    {
      href: `${base}/brands`,
      label: labels.brands,
      icon: <TagIcon className="size-6" />,
      active: (p) => p.startsWith(`${base}/brands`),
    },
    {
      href: '#contact',
      label: labels.contact,
      icon: <ChatIcon className="size-6" />,
      active: () => false,
    },
  ];
  return (
    <nav
      aria-label={labels.menu}
      className="border-line fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {items.map((item) => {
          const active = item.active(path);
          const className = `relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-primary' : 'text-muted'}`;
          const content = (
            <>
              {active && (
                <span
                  aria-hidden
                  className="bg-primary absolute top-0 h-0.5 w-8 rounded-b-full"
                />
              )}
              {item.icon}
              {item.label}
            </>
          );
          return (
            <li key={item.label} className="flex-1">
              {item.href.startsWith('#') ? (
                <a href={item.href} className={className}>
                  {content}
                </a>
              ) : (
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={className}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
