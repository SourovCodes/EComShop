import type { EduSettings } from '@ecomshop/shared';
import { LanguageSwitcher } from '@ecomshop/storefront/components/language-switcher';
import type { CategoryNode } from '@ecomshop/storefront/lib/categories';
import type { Language, Texts } from '@ecomshop/storefront/lib/i18n';
import Form from 'next/form';
import Image from 'next/image';
import Link from 'next/link';
import type { ShopTexts } from '@/lib/texts';
import { PhoneIcon, SearchIcon } from './icons';

type Props = {
  shopName: string;
  settings: EduSettings;
  /** The shop's top categories, for the menu on large screens. */
  categories: CategoryNode[];
  language: Language;
  t: Texts;
  st: ShopTexts;
};

/** The search, always in view: Enter searches (the button is for readers). */
function SearchBox({
  language,
  t,
  id,
}: Pick<Props, 'language' | 't'> & { id: string }) {
  return (
    <search className="block w-full">
      <Form action={`/${language}/search`} className="relative w-full">
        <label htmlFor={id} className="sr-only">
          {t.search}
        </label>
        <SearchIcon className="text-muted pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2" />
        <input
          id={id}
          name="q"
          type="search"
          required
          maxLength={200}
          enterKeyHint="search"
          placeholder={t.search}
          className="bg-surface text-heading placeholder:text-muted focus:ring-heading/20 h-11 w-full rounded-full pr-4 pl-11 text-[15px] outline-none focus:bg-white focus:ring-2"
        />
        <button type="submit" className="sr-only">
          {t.searchButton}
        </button>
      </Form>
    </search>
  );
}

/** How many top categories the menu shows; the rest are on the categories page. */
const MENU_CATEGORIES = 7;

/**
 * The header, sticky. Phones: logo and languages, then the search across
 * the whole width. Large screens: logo, search, phone and languages in one
 * row, and the top categories as a menu under it.
 */
export function Header({
  shopName,
  settings,
  categories,
  language,
  t,
  st,
}: Props) {
  const menuLink =
    'hover:text-heading block rounded-full px-3 py-2 transition-colors hover:bg-surface';
  return (
    <header className="border-line sticky top-0 z-30 border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center gap-4 px-4 sm:px-6 md:h-[4.5rem] md:gap-8">
        <Link href={`/${language}`} className="shrink-0" aria-label={shopName}>
          <Image
            src="/images/logo.png"
            alt={shopName}
            width={500}
            height={130}
            priority
            className="h-8 w-auto md:h-10"
          />
        </Link>
        <div className="hidden max-w-xl flex-1 md:block">
          <SearchBox language={language} t={t} id="search-wide" />
        </div>
        {settings.phone && (
          <a
            href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}
            aria-label={`${st.callUs}: ${settings.phone}`}
            className="ml-auto hidden items-center gap-2.5 lg:flex"
          >
            <span className="bg-primary-soft text-primary flex size-9 items-center justify-center rounded-full">
              <PhoneIcon className="size-[18px]" />
            </span>
            <span className="leading-tight">
              <span className="text-heading block text-sm font-semibold">
                {settings.phone}
              </span>
              {settings.phoneHours && (
                <span className="text-muted block text-xs">
                  {settings.phoneHours}
                </span>
              )}
            </span>
          </a>
        )}
        <div className="ml-auto lg:ml-0">
          <LanguageSwitcher language={language} label={t.language} />
        </div>
      </div>
      <div className="px-4 pb-3 sm:px-6 md:hidden">
        <SearchBox language={language} t={t} id="search" />
      </div>
      <nav aria-label={t.menu} className="border-line hidden border-t md:block">
        {/* Tablets: one row that scrolls sideways; from lg the hover menus. */}
        <ul className="text-body no-scrollbar mx-auto flex w-full max-w-[1240px] items-center gap-1 overflow-x-auto px-4 py-1.5 text-sm font-medium whitespace-nowrap sm:px-6 lg:overflow-visible">
          <li>
            <Link
              href={`/${language}/categories`}
              className={`${menuLink} text-heading font-semibold`}
            >
              {t.categories}
            </Link>
          </li>
          {categories.slice(0, MENU_CATEGORIES).map((category) => (
            <li key={category.id} className="group relative">
              <Link href={category.href} className={menuLink}>
                {category.name}
              </Link>
              {category.children.length > 0 && (
                // Opens on hover and for the keyboard (from lg: on tablets the
                // row scrolls, which would clip it).
                <ul className="ring-line invisible absolute top-full left-0 z-20 hidden min-w-60 lg:block rounded-2xl bg-white p-2 opacity-0 shadow-[var(--shadow-card)] ring-1 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  {category.children.map((child) => (
                    <li key={child.id}>
                      <Link
                        href={child.href}
                        className="hover:bg-surface hover:text-heading block rounded-lg px-3 py-2"
                      >
                        {child.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          <li className="ml-auto">
            <Link href={`/${language}/brands`} className={menuLink}>
              {t.brands}
            </Link>
          </li>
          <li>
            <a href="#contact" className={menuLink}>
              {t.contact}
            </a>
          </li>
        </ul>
      </nav>
    </header>
  );
}
