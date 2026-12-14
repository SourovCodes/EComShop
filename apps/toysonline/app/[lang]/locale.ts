import { notFound } from 'next/navigation';
import { lang } from 'next/root-params';
import { isLocale, type Locale } from '@ecomshop/storefront/i18n';

/** The page's language (the /de, /fr… segment); not found for any other. */
export async function currentLocale(): Promise<Locale> {
  const value = await lang();
  if (!isLocale(value)) notFound();
  return value;
}
