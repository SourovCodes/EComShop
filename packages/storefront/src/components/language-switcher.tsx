'use client';

import { LANGUAGE_NAMES, LANGUAGES, type Language } from '../lib/i18n';

/**
 * Links to this page in the other languages. A click works out the page's
 * own address in the browser (query string included); without JavaScript a
 * link goes to that language's start page. Nothing with one language.
 */
export function LanguageSwitcher({
  language,
  label,
}: {
  language: Language;
  label: string;
}) {
  if (LANGUAGES.length < 2) return null;
  return (
    <nav aria-label={label}>
      <ul className="bg-surface flex gap-0.5 rounded-full p-0.5 text-xs">
        {LANGUAGES.map((option) => (
          <li key={option}>
            <a
              href={`/${option}`}
              hrefLang={option}
              lang={option}
              title={LANGUAGE_NAMES[option]}
              aria-current={option === language ? 'true' : undefined}
              onClick={(event) => {
                event.preventDefault();
                const { pathname, search } = window.location;
                const rest = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, '');
                window.location.assign(`/${option}${rest}${search}`);
              }}
              className={`block rounded-full px-2 py-1 font-semibold uppercase ${option === language ? 'text-heading bg-white shadow-sm' : 'text-muted hover:text-heading'}`}
            >
              {option}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
