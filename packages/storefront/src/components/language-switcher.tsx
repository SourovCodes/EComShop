'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LOCALES, LOCALE_NAMES, type Locale } from '../i18n';

/**
 * Links to the same page in the other languages. Until the page's address
 * is known (it isn't while prerendering), they lead to the home pages.
 */
export function LanguageSwitcher({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
}) {
  return (
    <nav aria-label={label}>
      <Suspense fallback={<LanguageLinks locale={locale} rest="" />}>
        <CurrentPageLinks locale={locale} />
      </Suspense>
    </nav>
  );
}

function CurrentPageLinks({ locale }: { locale: Locale }) {
  // "/de/products/123" → "products/123"
  const rest = usePathname().split('/').slice(2).join('/');
  return <LanguageLinks locale={locale} rest={rest} />;
}

function LanguageLinks({ locale, rest }: { locale: Locale; rest: string }) {
  return (
    <ul className="flex items-center gap-0.5 text-xs font-semibold uppercase">
      {LOCALES.map((code) => (
        <li key={code}>
          <Link
            href={`/${code}${rest ? `/${rest}` : ''}`}
            hrefLang={code}
            lang={code}
            title={LOCALE_NAMES[code]}
            aria-current={code === locale ? 'true' : undefined}
            className={`rounded-full px-2 py-1 transition ${code === locale ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
          >
            {code}
          </Link>
        </li>
      ))}
    </ul>
  );
}
