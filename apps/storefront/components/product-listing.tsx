import {
  STOREFRONT_PAGE_SIZE,
  STOREFRONT_SORTS,
  type StorefrontSort,
} from '@ecomshop/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProducts } from '@/lib/api';
import type { Texts } from '@/lib/i18n';
import type { PageContext } from '@/lib/page';
import { ProductGrid } from './product-card';

export type ListingParams = { page?: string; sort?: string };

const SORT_LABELS: Record<StorefrontSort, (t: Texts) => string> = {
  name: (t) => t.sortName,
  'price-asc': (t) => t.sortPriceAsc,
  'price-desc': (t) => t.sortPriceDesc,
};

/** The first value of a query string field (it may be given twice). */
export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * A page of products with its sort links and paging. `path` is the page's
 * own address and `fixed` the query it always keeps (a search's `q`).
 */
export async function ProductListing({
  context,
  path,
  fixed = {},
  params,
  category,
  q,
  empty,
}: {
  context: PageContext;
  /** With its language, e.g. /fr/products. */
  path: string;
  fixed?: Record<string, string>;
  params: ListingParams;
  category?: string;
  q?: string;
  empty: string;
}) {
  const { shop, language, t } = context;
  const sort = (STOREFRONT_SORTS as readonly string[]).includes(
    params.sort ?? '',
  )
    ? (params.sort as StorefrontSort)
    : 'name';
  const page = /^[1-9]\d{0,5}$/.test(params.page ?? '')
    ? Number(params.page)
    : 1;
  const result = await getProducts(shop.id, language, {
    q,
    category,
    sort,
    offset: (page - 1) * STOREFRONT_PAGE_SIZE,
    limit: STOREFRONT_PAGE_SIZE,
  });
  if (!result) notFound();
  const pages = Math.max(1, Math.ceil(result.total / STOREFRONT_PAGE_SIZE));
  if (page > pages) notFound();

  const href = (next: { page?: number; sort?: StorefrontSort }) => {
    const query = new URLSearchParams(fixed);
    const toSort = next.sort ?? sort;
    const toPage = next.page ?? 1;
    if (toSort !== 'name') query.set('sort', toSort);
    if (toPage > 1) query.set('page', String(toPage));
    const text = query.toString();
    return text ? `${path}?${text}` : path;
  };

  if (result.total === 0) {
    return <p className="py-12 text-center text-neutral-500">{empty}</p>;
  }
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-600">
        <p>{t.productCount(result.total)}</p>
        {shop.pricesShown && (
          <p className="flex flex-wrap items-center gap-x-3">
            <span>{t.sortBy}</span>
            {STOREFRONT_SORTS.map((option) =>
              option === sort ? (
                <span key={option} className="font-medium text-neutral-950">
                  {SORT_LABELS[option](t)}
                </span>
              ) : (
                <Link
                  key={option}
                  href={href({ sort: option })}
                  className="underline-offset-4 hover:underline"
                >
                  {SORT_LABELS[option](t)}
                </Link>
              ),
            )}
          </p>
        )}
      </div>
      <ProductGrid context={context} products={result.items} />
      {pages > 1 && (
        <nav
          aria-label={t.pages}
          className="mt-8 flex items-center justify-center gap-4 text-sm"
        >
          {page > 1 ? (
            <Link
              href={href({ page: page - 1, sort })}
              className="rounded-md border border-neutral-300 px-3 py-1.5 hover:border-neutral-900"
            >
              {t.previous}
            </Link>
          ) : null}
          <span className="text-neutral-600">{t.pageOf(page, pages)}</span>
          {page < pages ? (
            <Link
              href={href({ page: page + 1, sort })}
              className="rounded-md border border-neutral-300 px-3 py-1.5 hover:border-neutral-900"
            >
              {t.next}
            </Link>
          ) : null}
        </nav>
      )}
    </section>
  );
}
