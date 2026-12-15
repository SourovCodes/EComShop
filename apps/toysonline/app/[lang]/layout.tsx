import type { Metadata } from 'next';
import Link from 'next/link';
import { LanguageSwitcher } from '@ecomshop/storefront/components';
import { LOCALES, MESSAGES } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';
import '../globals.css';

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export const metadata: Metadata = {
  title: { default: 'Toysonline', template: '%s · Toysonline' },
};

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const lang = await currentLocale();
  return (
    <html lang={lang}>
      <body>
        <header>
          <Link href={`/${lang}`}>Toysonline</Link>
          <LanguageSwitcher locale={lang} label={MESSAGES[lang].language} />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
