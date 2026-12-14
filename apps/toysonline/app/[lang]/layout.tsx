import type { Metadata } from 'next';
import { Nunito } from 'next/font/google';
import Link from 'next/link';
import { LanguageSwitcher } from '@ecomshop/storefront/components';
import { LOCALES, MESSAGES } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';
import { TEXTS } from './texts';
import '../globals.css';

const nunito = Nunito({ variable: '--font-nunito', subsets: ['latin'] });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const lang = await currentLocale();
  return {
    title: { default: 'Toysonline', template: '%s · Toysonline' },
    description: TEXTS[lang].heroText,
  };
}

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const lang = await currentLocale();
  const texts = TEXTS[lang];
  return (
    <html lang={lang} className={`${nunito.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="sticky top-0 z-10 border-b border-stone-200/70 bg-cream/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href={`/${lang}`} className="group flex items-center gap-2.5">
              <Logo />
              <span className="flex flex-col leading-none">
                <span className="text-xl font-extrabold tracking-tight text-stone-900">
                  Toys<span className="text-brand">online</span>
                </span>
                <span className="hidden text-[11px] font-semibold text-stone-500 sm:block">
                  {texts.tagline}
                </span>
              </span>
            </Link>
            <LanguageSwitcher locale={lang} label={MESSAGES[lang].language} />
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="mt-16 border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-8 text-sm text-stone-500 sm:flex-row sm:justify-between sm:px-6">
            <span className="font-bold text-stone-700">Toysonline</span>
            <span>{texts.footer}</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

/** Three building blocks: Toysonline's mark. */
function Logo() {
  return (
    <svg
      viewBox="0 0 36 36"
      aria-hidden
      className="size-9 transition group-hover:-rotate-6"
    >
      <rect x="2" y="16" width="16" height="16" rx="4" fill="#e5432d" />
      <rect x="18" y="16" width="16" height="16" rx="4" fill="#2f80ed" />
      <rect x="10" y="2" width="16" height="16" rx="4" fill="#f5b700" />
    </svg>
  );
}
