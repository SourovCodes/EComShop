'use client';

import type { StorefrontCategory } from '@ecomshop/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  categoryTree,
  type CategoryNode,
  type CategoryTree,
} from '../lib/categories';
import { texts, type Language } from '../lib/i18n';
import { Breadcrumbs } from './breadcrumbs';
import { CategoryChips } from './category-cards';
import { PageTitle } from './page-title';

// The catalog pages' frame, in the browser: the shop's categories are
// handed over once (CatalogProvider, around the whole app) and stay, so
// going from one category to another only waits for its products. The
// category tree, the path, the title and the subcategories follow the
// address at once.

const CatalogContext = createContext<{
  tree: CategoryTree;
  language: Language;
} | null>(null);

export function CatalogProvider({
  categories,
  language,
  children,
}: {
  /** The shop's visible categories, as the API lists them. */
  categories: StorefrontCategory[];
  language: Language;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ tree: categoryTree(categories, language), language }),
    [categories, language],
  );
  return <CatalogContext value={value}>{children}</CatalogContext>;
}

/** Where in the catalog the address is: a category, or every product. */
function usePlace() {
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error('The catalog needs a CatalogProvider');
  const parts = usePathname().split('/').filter(Boolean);
  let category: CategoryNode | undefined;
  if (parts[1] === 'c') {
    try {
      category = catalog.tree.byPath.get(
        parts.slice(2).map(decodeURIComponent).join('/').toLowerCase(),
      );
    } catch {
      // A broken % in the address: no category.
    }
  }
  return { ...catalog, category, all: parts[1] === 'products' };
}

function CategoryLinks({
  nodes,
  open,
}: {
  nodes: CategoryNode[];
  /** The ids from the top down to the category shown. */
  open: string[];
}) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        const current = open.at(-1) === node.id;
        return (
          <li key={node.id}>
            <Link
              href={node.href}
              aria-current={current ? 'page' : undefined}
              className={`block rounded-lg px-2.5 py-1.5 ${current ? 'bg-surface text-heading font-semibold' : 'hover:bg-surface hover:text-heading'}`}
            >
              {node.name}
            </Link>
            {open.includes(node.id) && node.children.length > 0 && (
              <div className="border-line mt-0.5 ml-3 border-l pl-2">
                <CategoryLinks nodes={node.children} open={open} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Around the pages that list products by category (a layout, so it stays
 * while the page inside changes): the path, the category tree beside the
 * list on large screens, the title and, on phones and tablets, the
 * subcategories as chips. `children` is the page: its products.
 */
export function CatalogFrame({ children }: { children: ReactNode }) {
  const { tree, language, category, all } = usePlace();
  const t = texts(language);
  const open = category?.trail.map((node) => node.id) ?? [];
  const head = category ? (
    <>
      <PageTitle>{category.name}</PageTitle>
      {/* From lg the tree beside the list has these. */}
      {category.children.length > 0 && (
        <div className="lg:hidden">
          <CategoryChips
            categories={category.children}
            first={{ href: category.href, label: t.allIn, current: true }}
          />
        </div>
      )}
    </>
  ) : all ? (
    <>
      <PageTitle>{t.allProducts}</PageTitle>
      <div className="lg:hidden">
        <CategoryChips categories={tree.roots} />
      </div>
    </>
  ) : null;
  return (
    <main>
      {(category || all) && (
        <Breadcrumbs
          context={{ language, t }}
          items={
            category
              ? category.trail.map((step) =>
                  step === category
                    ? { name: step.name }
                    : { name: step.name, href: step.href },
                )
              : [{ name: t.allProducts }]
          }
        />
      )}
      <div
        className={
          tree.roots.length > 0
            ? 'lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10'
            : undefined
        }
      >
        {tree.roots.length > 0 && (
          <aside className="hidden text-sm lg:block">
            <nav
              aria-label={t.categories}
              // Under the app's sticky header (--header-height in its
              // CSS); scrolls on its own when taller than the screen.
              className="no-scrollbar sticky top-[calc(var(--header-height,7rem)+1rem)] max-h-[calc(100vh-var(--header-height,7rem)-2rem)] overflow-y-auto overscroll-contain pb-4"
            >
              <h2 className="text-muted mb-2 px-2.5 text-xs font-semibold tracking-wider uppercase">
                {t.categories}
              </h2>
              <Link
                href={`/${language}/products`}
                aria-current={all ? 'page' : undefined}
                className={`mb-0.5 block rounded-lg px-2.5 py-1.5 ${all ? 'bg-surface text-heading font-semibold' : 'hover:bg-surface hover:text-heading'}`}
              >
                {t.allProducts}
              </Link>
              <CategoryLinks nodes={tree.roots} open={open} />
            </nav>
          </aside>
        )}
        <div className="min-w-0">
          {head}
          {children}
        </div>
      </div>
    </main>
  );
}
