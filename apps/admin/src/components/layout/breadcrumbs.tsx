import { Link, useMatches } from '@tanstack/react-router';
import { Fragment } from 'react';
import { lastListSearch } from '@/components/products/product-list';
import { lastShopListSearch } from '@/components/shops/shop-list';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

// Each page names itself for the breadcrumbs in its route's `staticData`:
// `crumb` is its own name (or reads it from the loader's data), `section`
// the list it belongs to. Pages are siblings in src/routes/_app, not nested,
// so the trail is built from these two rather than from the matched routes.
declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    crumb?: string | ((loaderData: unknown) => string);
    section?: 'products' | 'shops';
  }
}

const SECTIONS = {
  products: { label: 'Products', to: '/products' },
  shops: { label: 'Shops', to: '/shops' },
} as const;

/** The top bar's trail, e.g. Dashboard › Products › Abel blocks 12. */
export function Breadcrumbs() {
  const matches = useMatches();
  const page = matches.at(-1);
  const { crumb, section } = page?.staticData ?? {};
  const name =
    typeof crumb === 'function'
      ? // No loader data: the product or shop wasn't found.
        page?.loaderData !== undefined
        ? crumb(page.loaderData)
        : 'Not found'
      : crumb;
  const isDashboard = page?.routeId === '/_app/';
  const links = [
    ...(isDashboard ? [] : [{ label: 'Dashboard', to: '/' as const }]),
    ...(section ? [SECTIONS[section]] : []),
  ];

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {links.map((link) => (
          <Fragment key={link.to}>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={
                  link.to === '/products' ? (
                    // Back to the list as it was left (search, filters, page).
                    <Link to={link.to} search={lastListSearch()} />
                  ) : link.to === '/shops' ? (
                    <Link to={link.to} search={lastShopListSearch()} />
                  ) : (
                    <Link to={link.to} />
                  )
                }
              >
                {link.label}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </Fragment>
        ))}
        {name && (
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate">{name}</BreadcrumbPage>
          </BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
