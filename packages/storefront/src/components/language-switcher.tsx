'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { LOCALES, LOCALE_NAMES, type Locale } from '../i18n';

/**
 * Links to the same page in the other languages, query (?page=…) included.
 * In the prerendered page they are `?lang=fr`, which the locale proxy sends
 * to the same page in that language (so they work before the page knows its
 * address, and without JavaScript); then they become the exact addresses.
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
      <Suspense
        fallback={
          <LanguageLinks locale={locale} hrefFor={(code) => `?lang=${code}`} />
        }
      >
        <CurrentPageLinks locale={locale} />
      </Suspense>
    </nav>
  );
}

function CurrentPageLinks({ locale }: { locale: Locale }) {
  // "/de/products/123" → "products/123"
  const rest = usePathname().split('/').slice(2).join('/');
  const query = useSearchParams().toString();
  return (
    <LanguageLinks
      locale={locale}
      hrefFor={(code) =>
        `/${code}${rest ? `/${rest}` : ''}${query ? `?${query}` : ''}`
      }
    />
  );
}

function LanguageLinks({
  locale,
  hrefFor,
}: {
  locale: Locale;
  hrefFor: (code: Locale) => string;
}) {
  return (
    <ul className="flex items-center gap-0.5 text-xs font-semibold uppercase">
      {LOCALES.map((code) => (
        <li key={code}>
          <Link
            href={hrefFor(code)}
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
