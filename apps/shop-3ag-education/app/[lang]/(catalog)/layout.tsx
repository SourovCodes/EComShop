import { CatalogFrame } from '@ecomshop/storefront/components/catalog';
import type { ReactNode } from 'react';
import { PageFrame } from '@/components/page-frame';

// Around the product lists (all products, a category). It stays while
// the visitor goes from one category to the next, so only the products
// load again.
export default function CatalogLayout({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <CatalogFrame>{children}</CatalogFrame>
    </PageFrame>
  );
}
