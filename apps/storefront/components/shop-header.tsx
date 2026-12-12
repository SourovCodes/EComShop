import type { StorefrontShop } from '@ecomshop/shared';
import Form from 'next/form';
import Link from 'next/link';
import type { ComponentType } from 'react';
import type { CategoryNode } from '@/lib/categories';

export type HeaderProps = { shop: StorefrontShop; categories: CategoryNode[] };

function SearchBox() {
  return (
    <Form action="/search" className="flex w-full max-w-md">
      <label htmlFor="search" className="sr-only">
        Produkte suchen
      </label>
      <input
        id="search"
        name="q"
        type="search"
        required
        maxLength={200}
        placeholder="Produkte suchen"
        className="w-full min-w-0 rounded-l-md border border-r-0 border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900"
      />
      <button
        type="submit"
        className="rounded-r-md bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-700"
      >
        Suchen
      </button>
    </Form>
  );
}

function DefaultHeader({ shop, categories }: HeaderProps) {
  return (
    <header className="border-b border-neutral-200">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4">
        <Link href="/" className="text-xl font-semibold tracking-tight">
          {shop.name}
        </Link>
        <div className="flex flex-1 justify-end">
          <SearchBox />
        </div>
      </div>
      <nav
        aria-label="Kategorien"
        className="mx-auto w-full max-w-6xl overflow-x-auto px-4"
      >
        <ul className="flex gap-6 text-sm whitespace-nowrap">
          <li>
            <Link
              href="/products"
              className="block py-3 text-neutral-700 hover:text-neutral-950"
            >
              Alle Produkte
            </Link>
          </li>
          {categories.map((category) => (
            <li key={category.id}>
              <Link
                href={category.href}
                className="block py-3 text-neutral-700 hover:text-neutral-950"
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

/**
 * The coded header designs a shop can pick (its `headerVariant`). A name
 * with no design here shows the default.
 */
const HEADERS: Record<string, ComponentType<HeaderProps>> = {
  default: DefaultHeader,
};

export function ShopHeader(props: HeaderProps) {
  const Header = HEADERS[props.shop.headerVariant] ?? DefaultHeader;
  return <Header {...props} />;
}
