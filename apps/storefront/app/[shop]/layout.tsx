import { Suspense, type ReactNode } from 'react';
import { Message } from '@/components/message';
import { ShopFooter } from '@/components/shop-footer';
import { ShopHeader } from '@/components/shop-header';
import { getCategories, getShop } from '@/lib/api';
import { categoryTree } from '@/lib/categories';

// `shop` is a shop's id, put in front of the path by proxy.ts from the
// request's domain ("none" when the address shows no shop).

async function ShopFrame({
  params,
  children,
}: {
  params: Promise<{ shop: string }>;
  children: ReactNode;
}) {
  const { shop: shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) {
    return (
      <Message title="Kein Shop unter dieser Adresse" home={false}>
        Bitte prüfen Sie die Adresse.
      </Message>
    );
  }
  const { roots } = categoryTree(await getCategories(shop.id));
  return (
    <>
      <ShopHeader shop={shop} categories={roots} />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </div>
      <ShopFooter shop={shop} />
    </>
  );
}

export default function ShopLayout({
  children,
  params,
}: LayoutProps<'/[shop]'>) {
  return (
    <Suspense
      fallback={<div className="h-[7.5rem] border-b border-neutral-200" />}
    >
      <ShopFrame params={params}>{children}</ShopFrame>
    </Suspense>
  );
}
