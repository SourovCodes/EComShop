'use client';

import { CartCount, CartIcon } from '@ecomshop/storefront/components/cart';
import type { Language } from '@ecomshop/storefront/lib/i18n';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { GridIcon, HomeIcon, TagIcon } from './icons';

type Item = {
  href: string;
  label: string;
  icon: ReactNode;
  /** Whether the page shown belongs to it. */
  active: (path: string) => boolean;
};

/**
 * The tab bar at the bottom of phones and small tablets, where a thumb
 * reaches: start, categories, all products, the cart. Hidden from md up, where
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
    products: string;
    cart: string;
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
        p.startsWith(`${base}/categories`) || p.startsWith(`${base}/c/`),
    },
    {
      href: `${base}/products`,
      label: labels.products,
      icon: <TagIcon className="size-6" />,
      active: (p) =>
        p.startsWith(`${base}/products`) || p.startsWith(`${base}/p/`),
    },
    {
      href: `${base}/cart`,
      label: labels.cart,
      icon: (
        <span className="relative">
          <CartIcon className="size-6" />
          <CartCount className="absolute -top-2 -right-3" />
        </span>
      ),
      active: (p) => p.startsWith(`${base}/cart`),
    },
  ];
  return (
    <nav
      aria-label={labels.menu}
      className="border-line fixed inset-x-0 bottom-0 z-40 rounded-t-3xl border-t-2 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(29_39_87/0.25)] md:hidden"
    >
      <ul className="mx-auto flex max-w-lg px-2">
        {items.map((item) => {
          const active = item.active(path);
          const className = `flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-bold ${active ? 'text-heading' : 'text-muted'}`;
          const content = (
            <>
              {/* The tab shown sits on a sunny pill. */}
              <span
                className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? 'bg-sun' : ''}`}
              >
                {item.icon}
              </span>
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
