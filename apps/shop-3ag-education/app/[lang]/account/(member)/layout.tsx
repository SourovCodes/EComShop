import { AccountFrame } from '@ecomshop/storefront/screens/account';
import type { ReactNode } from 'react';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

// Around the signed-in account's pages (shared): who is signed in and the
// way between the pages. It stays while one page gives way to the next.
export default function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  return (
    <PageFrame>
      <AccountFrame shopKey={SHOP_KEY} params={params}>
        {children}
      </AccountFrame>
    </PageFrame>
  );
}
