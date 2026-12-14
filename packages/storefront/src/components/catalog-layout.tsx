import Link from 'next/link';
import type { ReactNode } from 'react';
import { getCategories } from '../lib/api';
import { categoryTree, type CategoryNode } from '../lib/categories';
import type { PageContext } from '../lib/page';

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
 * A catalog page with the shop's category tree beside it on large screens.
 * Phones and tablets get the subcategories as chips above the list instead
 * (each screen adds them), so nothing pushes the products down.
 */
export async function CatalogLayout({
  context,
  categoryId,
  children,
}: {
  context: PageContext;
  /** The category this page shows, if it is one. */
  categoryId?: string;
  children: ReactNode;
}) {
  const { shop, language, t } = context;
  const tree = categoryTree(await getCategories(shop.id), language);
  if (tree.roots.length === 0) return <>{children}</>;
  const open =
    (categoryId ? tree.byId.get(categoryId)?.trail : undefined)?.map(
      (node) => node.id,
    ) ?? [];
  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
      <aside className="hidden text-sm lg:block">
        <nav
          aria-label={t.categories}
          // Under the app's sticky header (--header-height in its CSS);
          // scrolls on its own when taller than the screen (a long tree).
          className="no-scrollbar sticky top-[calc(var(--header-height,7rem)+1rem)] max-h-[calc(100vh-var(--header-height,7rem)-2rem)] overflow-y-auto overscroll-contain pb-4"
        >
          <h2 className="text-muted mb-2 px-2.5 text-xs font-semibold tracking-wider uppercase">
            {t.categories}
          </h2>
          <Link
            href={`/${language}/products`}
            aria-current={!categoryId ? 'page' : undefined}
            className={`mb-0.5 block rounded-lg px-2.5 py-1.5 ${!categoryId ? 'bg-surface text-heading font-semibold' : 'hover:bg-surface hover:text-heading'}`}
          >
            {t.allProducts}
          </Link>
          <CategoryLinks nodes={tree.roots} open={open} />
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
