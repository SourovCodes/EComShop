import type { StorefrontShop } from '@ecomshop/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { getShop } from './api';
import { isLanguage, texts, type Language, type Texts } from './i18n';

type Params = Promise<{ lang: string }>;

export type PageContext = {
  shop: StorefrontShop;
  language: Language;
  t: Texts;
};

/**
 * A page's shop (the one its app is for, by its key in code) and language;
 * the not-found page without either. Pages are made per request, never
 * while building: the catalog comes from the API, which a build can't ask.
 */
export async function pageContext(
  shopKey: string,
  params: Params,
): Promise<PageContext> {
  await connection();
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const shop = await getShop(shopKey);
  if (!shop) notFound();
  return { shop, language: lang, t: texts(lang) };
}

/** "Title | Shop name" (the shop's name alone without a title). */
export async function pageTitle(
  shopKey: string,
  params: Params,
  title?: string | null | ((t: Texts) => string),
): Promise<Metadata> {
  await connection();
  const { lang } = await params;
  const shop = await getShop(shopKey).catch(() => null);
  if (!shop) return {};
  const text = typeof title === 'function' ? title(texts(lang)) : title;
  return { title: text ? `${text} | ${shop.name}` : shop.name };
}
