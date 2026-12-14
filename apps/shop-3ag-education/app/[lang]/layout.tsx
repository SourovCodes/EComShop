import { CartProvider } from '@ecomshop/storefront/components/cart';
import { CatalogProvider } from '@ecomshop/storefront/components/catalog';
import { Message } from '@ecomshop/storefront/components/message';
import { getCategories, getShop } from '@ecomshop/storefront/lib/api';
import { categoryTree } from '@ecomshop/storefront/lib/categories';
import { isLanguage, LANGUAGES, texts } from '@ecomshop/storefront/lib/i18n';
import type { Metadata } from 'next';
import { Fredoka, Nunito } from 'next/font/google';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { BottomNav } from '@/components/bottom-nav';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { CONTACT, SHOP_KEY } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';
import '../globals.css';

// Two round, friendly variable fonts: Fredoka for headings, Nunito for text.
const fredoka = Fredoka({ variable: '--font-fredoka', subsets: ['latin'] });
const nunito = Nunito({ variable: '--font-nunito', subsets: ['latin'] });

export const metadata: Metadata = {
  title: '3ag Education',
};

/** The languages are known ahead, so the page's frame is built per language. */
export function generateStaticParams() {
  return LANGUAGES.map((lang) => ({ lang }));
}

/** The header and footer around every page. */
async function ShopFrame({
  lang,
  children,
}: {
  lang: string;
  children: ReactNode;
}) {
  // Per request, never while building: the shop comes from the API.
  await connection();
  const t = texts(lang);
  const shop = isLanguage(lang) ? await getShop(SHOP_KEY) : null;
  if (!shop || !isLanguage(lang)) {
    return <Message title={t.noShopTitle}>{t.noShopText}</Message>;
  }
  const st = shopTexts(lang);
  const categories = await getCategories(shop.id);
  const { roots } = categoryTree(categories, lang);
  return (
    <CartProvider shopId={shop.id}>
      <CatalogProvider categories={categories} language={lang}>
        <Header
          shopName={shop.name}
          contact={CONTACT}
          categories={roots}
          language={lang}
          t={t}
          st={st}
        />
        <div className="flex-1">{children}</div>
        <Footer shop={shop} contact={CONTACT} language={lang} t={t} st={st} />
        <BottomNav
          language={lang}
          labels={{
            home: st.home,
            categories: t.categories,
            products: t.products,
            cart: t.cart,
            menu: t.menu,
          }}
        />
      </CatalogProvider>
    </CartProvider>
  );
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return (
    <html
      lang={`${lang}-CH`}
      className={`${fredoka.variable} ${nunito.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] font-sans md:pb-0">
        <Suspense
          fallback={<div className="border-line h-28 border-b bg-white" />}
        >
          <ShopFrame lang={lang}>{children}</ShopFrame>
        </Suspense>
      </body>
    </html>
  );
}
