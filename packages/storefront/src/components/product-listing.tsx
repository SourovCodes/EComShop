import {
  STOREFRONT_PAGE_SIZE,
  STOREFRONT_SORTS,
  type StorefrontSort,
} from '@ecomshop/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProducts } from '../lib/api';
import type { Texts } from '../lib/i18n';
import type { PageContext } from '../lib/page';
import { ProductGrid } from './product-card';
import { SortSelect } from './sort-select';

/** From the address: `stock=1` lists only what is in stock. */
export type ListingParams = { page?: string; sort?: string; stock?: string };

const SORT_LABELS: Record<StorefrontSort, (t: Texts) => string> = {
  name: (t) => t.sortName,
  newest: (t) => t.sortNewest,
  'price-asc': (t) => t.sortPriceAsc,
  'price-desc': (t) => t.sortPriceDesc,
};

/** The first value of a query string field (it may be given twice). */
export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const pill =
  'inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition';

/**
 * A page of products with its toolbar (count, in stock only, order) and
 * paging. `path` is the page's own address and `fixed` the query it always
 * keeps (a search's `q`).
 */
export async function ProductListing({
  context,
  path,
  fixed = {},
  params,
  category,
  manufacturer,
  q,
  empty,
  wide,
}: {
  context: PageContext;
  /** With its language, e.g. /fr/products. */
  path: string;
  fixed?: Record<string, string>;
  params: ListingParams;
  category?: string;
  /** Only this manufacturer's products (a brand's page). */
  manufacturer?: string;
  q?: string;
  empty: string;
  /** Four products in a row on large screens. */
  wide?: boolean;
}) {
  const { shop, t } = context;
  const sort = (STOREFRONT_SORTS as readonly string[]).includes(
    params.sort ?? '',
  )
    ? (params.sort as StorefrontSort)
    : 'name';
  const page = /^[1-9]\d{0,5}$/.test(params.page ?? '')
    ? Number(params.page)
    : 1;
  const inStock = params.stock === '1';
  const result = await getProducts(shop.id, {
    q,
    category,
    manufacturer,
    inStock,
    sort,
    offset: (page - 1) * STOREFRONT_PAGE_SIZE,
    limit: STOREFRONT_PAGE_SIZE,
  });
  if (!result) notFound();
  const pages = Math.max(1, Math.ceil(result.total / STOREFRONT_PAGE_SIZE));
  if (page > pages) notFound();

  const href = (next: {
    page?: number;
    sort?: StorefrontSort;
    inStock?: boolean;
  }) => {
    const query = new URLSearchParams(fixed);
    const toSort = next.sort ?? sort;
    const toPage = next.page ?? 1;
    if (next.inStock ?? inStock) query.set('stock', '1');
    if (toSort !== 'name') query.set('sort', toSort);
    if (toPage > 1) query.set('page', String(toPage));
    const text = query.toString();
    return text ? `${path}?${text}` : path;
  };

  const toolbar = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-muted text-sm">{t.productCount(result.total)}</p>
      <div className="flex items-center gap-2">
        {/* A link drawn as a toggle: the list is filtered on the server. */}
        <Link
          href={href({ inStock: !inStock })}
          scroll={false}
          aria-current={inStock ? 'true' : undefined}
          className={`${pill} ${inStock ? 'bg-heading text-white' : 'text-heading ring-line hover:ring-heading bg-white ring-1'}`}
        >
          <span
            aria-hidden
            className={`size-2 rounded-full ${inStock ? 'bg-white' : 'bg-success'}`}
          />
          {t.onlyInStock}
        </Link>
        {shop.pricesShown && (
          <SortSelect
            label={t.sortBy}
            value={sort}
            options={STOREFRONT_SORTS.map((option) => ({
              value: option,
              label: SORT_LABELS[option](t),
              href: href({ sort: option }),
            }))}
          />
        )}
      </div>
    </div>
  );

  if (result.total === 0) {
    return (
      <section>
        {inStock && toolbar}
        <p className="text-muted rounded-card bg-surface px-6 py-16 text-center">
          {empty}
        </p>
      </section>
    );
  }
  const step = `${pill} text-heading ring-line hover:ring-heading bg-white ring-1`;
  return (
    <section>
      {toolbar}
      <ProductGrid context={context} products={result.items} wide={wide} />
      {pages > 1 && (
        <nav
          aria-label={t.pages}
          className="mt-8 flex items-center justify-center gap-3 text-sm"
        >
          {page > 1 && (
            <Link href={href({ page: page - 1, sort })} className={step}>
              {t.previous}
            </Link>
          )}
          <span className="text-muted px-2 tabular-nums">
            {t.pageOf(page, pages)}
          </span>
          {page < pages && (
            <Link href={href({ page: page + 1, sort })} className={step}>
              {t.next}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
