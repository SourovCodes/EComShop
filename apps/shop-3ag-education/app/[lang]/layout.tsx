import { Message } from '@ecomshop/storefront/components/message';
import { getCategories, getShop } from '@ecomshop/storefront/lib/api';
import { categoryTree } from '@ecomshop/storefront/lib/categories';
import { isLanguage, LANGUAGES, texts } from '@ecomshop/storefront/lib/i18n';
import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { Announcements } from '@/components/announcements';
import { BottomNav } from '@/components/bottom-nav';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { SHOP_KEY, shopSettings } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';
import '../globals.css';

// One variable font for everything: one file to load, many weights.
const jakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: '3ag Education',
};

/** The languages are known ahead, so the page's frame is built per language. */
export function generateStaticParams() {
  return LANGUAGES.map((lang) => ({ lang }));
}

/** The header and footer around every page, from the shop's settings. */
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
  const settings = shopSettings(shop);
  const st = shopTexts(lang);
  const { roots } = categoryTree(await getCategories(shop.id, lang), lang);
  return (
    <>
      <Announcements items={settings.announcements} label={st.announcements} />
      <Header
        shopName={shop.name}
        settings={settings}
        categories={roots}
        language={lang}
        t={t}
        st={st}
      />
      <div className="flex-1">{children}</div>
      <Footer shop={shop} settings={settings} language={lang} t={t} st={st} />
      <BottomNav
        language={lang}
        labels={{
          home: st.home,
          categories: t.categories,
          brands: t.brands,
          contact: t.contact,
          menu: t.menu,
        }}
      />
    </>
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
      className={`${jakarta.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pb-[calc(3.75rem+env(safe-area-inset-bottom))] font-sans md:pb-0">
        <Suspense
          fallback={<div className="border-line h-28 border-b bg-white" />}
        >
          <ShopFrame lang={lang}>{children}</ShopFrame>
        </Suspense>
      </body>
    </html>
  );
}
