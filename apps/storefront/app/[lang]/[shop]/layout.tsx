import { Suspense, type ReactNode } from 'react';
import { Message } from '@/components/message';
import { ShopFooter } from '@/components/shop-footer';
import { ShopHeader } from '@/components/shop-header';
import { getCategories, getShop } from '@/lib/api';
import { categoryTree } from '@/lib/categories';
import { isLanguage, texts } from '@/lib/i18n';

// `shop` is a shop's id, put after the language by proxy.ts from the
// request's domain ("none" when the address shows no shop).

async function ShopFrame({
  params,
  children,
}: {
  params: Promise<{ lang: string; shop: string }>;
  children: ReactNode;
}) {
  const { lang, shop: shopId } = await params;
  const t = texts(lang);
  const shop = isLanguage(lang) ? await getShop(shopId) : null;
  if (!shop || !isLanguage(lang)) {
    return <Message title={t.noShopTitle}>{t.noShopText}</Message>;
  }
  const { roots } = categoryTree(await getCategories(shop.id, lang), lang);
  return (
    <>
      <ShopHeader shop={shop} categories={roots} language={lang} t={t} />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </div>
      <ShopFooter shop={shop} t={t} />
    </>
  );
}

export default function ShopLayout({
  children,
  params,
}: LayoutProps<'/[lang]/[shop]'>) {
  return (
    <Suspense
      fallback={<div className="h-[7.5rem] border-b border-neutral-200" />}
    >
      <ShopFrame params={params}>{children}</ShopFrame>
    </Suspense>
  );
}
