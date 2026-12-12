import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getShop } from './api';

/** The shop a page belongs to; the not-found page when there is none. */
export async function pageShop(params: Promise<{ shop: string }>) {
  const { shop: shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) notFound();
  return shop;
}

/** "Title | Shop name" (the shop's name alone without a title). */
export async function pageTitle(
  params: Promise<{ shop: string }>,
  title?: string | null,
): Promise<Metadata> {
  const { shop: shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) return {};
  return { title: title ? `${title} | ${shop.name}` : shop.name };
}
