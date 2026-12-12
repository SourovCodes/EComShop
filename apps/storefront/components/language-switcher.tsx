'use client';

import { LANGUAGE_NAMES, LANGUAGES, type Language } from '@/lib/i18n';

/**
 * Links to this page in the other languages. The page's own address is
 * only known in the browser (the server sees it with the shop's id in it),
 * so a click works it out there; without JavaScript a link goes to that
 * language's start page.
 */
export function LanguageSwitcher({
  language,
  label,
}: {
  language: Language;
  label: string;
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex gap-1 text-xs">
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
              className={`block rounded px-1.5 py-1 uppercase ${option === language ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-100'}`}
            >
              {option}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
