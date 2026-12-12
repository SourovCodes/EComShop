import type { StorefrontShop } from '@ecomshop/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getShop } from './api';
import { isLanguage, texts, type Language, type Texts } from './i18n';

type Params = Promise<{ lang: string; shop: string }>;

export type PageContext = {
  shop: StorefrontShop;
  language: Language;
  t: Texts;
};

/** A page's shop and language; the not-found page without either. */
export async function pageContext(params: Params): Promise<PageContext> {
  const { lang, shop: shopId } = await params;
  if (!isLanguage(lang)) notFound();
  const shop = await getShop(shopId);
  if (!shop) notFound();
  return { shop, language: lang, t: texts(lang) };
}

/** "Title | Shop name" (the shop's name alone without a title). */
export async function pageTitle(
  params: Params,
  title?: string | null | ((t: Texts) => string),
): Promise<Metadata> {
  const { lang, shop: shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) return {};
  const text = typeof title === 'function' ? title(texts(lang)) : title;
  return { title: text ? `${text} | ${shop.name}` : shop.name };
}
