import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import Link from 'next/link';
import { LanguageSwitcher } from '@ecomshop/storefront/components';
import { LOCALES, MESSAGES, type Locale } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';
import '../globals.css';

const geist = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

/** Toysonline's description for search results, in each language. */
const DESCRIPTION: Record<Locale, string> = {
  de: 'Spielwaren, Spiele und Lernmaterial für jedes Alter, aus der Schweiz.',
  fr: 'Jouets, jeux et matériel d’apprentissage pour tous les âges, de Suisse.',
  it: 'Giocattoli, giochi e materiale didattico per tutte le età, dalla Svizzera.',
  en: 'Toys, games and learning materials for every age, from Switzerland.',
};

export async function generateMetadata(): Promise<Metadata> {
  const lang = await currentLocale();
  return {
    title: { default: 'Toysonline', template: '%s · Toysonline' },
    description: DESCRIPTION[lang],
  };
}

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const lang = await currentLocale();
  return (
    <html lang={lang} className={`${geist.variable} antialiased`}>
      <body className="flex min-h-svh flex-col">
        <header className="border-b">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
            <Link href={`/${lang}`} className="font-semibold">
              Toysonline
            </Link>
            <LanguageSwitcher locale={lang} label={MESSAGES[lang].language} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
