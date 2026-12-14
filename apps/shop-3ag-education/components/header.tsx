import type { CategoryNode } from '@ecomshop/storefront/lib/categories';
import type { Language, Texts } from '@ecomshop/storefront/lib/i18n';
import { CartCount, CartIcon } from '@ecomshop/storefront/components/cart';
import Form from 'next/form';
import Image from 'next/image';
import Link from 'next/link';
import { phoneHref, type Contact } from '@/lib/shop';
import type { ShopTexts } from '@/lib/texts';
import { PhoneIcon, SearchIcon, UserIcon } from './icons';

type Props = {
  shopName: string;
  contact: Contact;
  /** The shop's top categories, for the menu on large screens. */
  categories: CategoryNode[];
  language: Language;
  t: Texts;
  st: ShopTexts;
};

/** The toy box's colours in turn, for dots and tiles. */
const DOTS = ['bg-sun', 'bg-sky', 'bg-leaf', 'bg-berry', 'bg-grape'];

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
        <input
          id={id}
          name="q"
          type="search"
          required
          maxLength={200}
          enterKeyHint="search"
          placeholder={t.search}
          className="border-line text-heading placeholder:text-muted focus:border-sun h-12 w-full rounded-full border-2 bg-white pr-14 pl-5 text-base font-semibold outline-none"
        />
        <button
          type="submit"
          aria-label={t.searchButton}
          className="bg-sun text-heading absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full"
        >
          <SearchIcon className="size-5" />
        </button>
      </Form>
    </search>
  );
}

/** How many top categories the menu shows; the rest are on the categories page. */
const MENU_CATEGORIES = 7;

/**
 * The header. Phones: a thin strip of promises, then logo and a call
 * button, then the search across the whole width (the part that stays in
 * view). Large screens: logo, search and phone in one row, and the top
 * categories as a menu under it.
 */
export function Header({
  shopName,
  contact,
  categories,
  language,
  t,
  st,
}: Props) {
  const menuLink =
    'hover:bg-surface flex items-center gap-2 rounded-full px-3 py-2 transition-colors';
  return (
    <>
      <p className="bg-heading px-4 py-1.5 text-center text-xs font-bold text-white">
        <span className="sm:hidden">{st.stripShort}</span>
        <span className="hidden sm:inline">{st.strip}</span>
      </p>
      <header className="border-line sticky top-0 z-30 border-b-2 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center gap-2.5 px-4 sm:gap-4 sm:px-6 md:h-20 md:gap-8">
          <Link
            href={`/${language}`}
            className="shrink-0"
            aria-label={shopName}
          >
            <Image
              src="/images/logo.png"
              alt={shopName}
              width={500}
              height={130}
              priority
              className="h-9 w-auto md:h-11"
            />
          </Link>
          <div className="hidden max-w-xl flex-1 md:block">
            <SearchBox language={language} t={t} id="search-wide" />
          </div>
          <a
            href={phoneHref(contact.phone)}
            aria-label={`${st.callUs}: ${contact.phone}`}
            className="ml-auto flex items-center gap-2.5"
          >
            <span className="bg-leaf-soft text-heading flex size-11 items-center justify-center rounded-full">
              <PhoneIcon className="size-5" />
            </span>
            <span className="hidden leading-tight lg:block">
              <span className="font-heading text-heading block text-base font-semibold">
                {contact.phone}
              </span>
              <span className="text-muted block text-xs font-semibold">
                {contact.phoneHours}
              </span>
            </span>
          </a>
          <Link
            href={`/${language}/account`}
            aria-label={t.account.account}
            className="bg-sky-soft text-heading flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <UserIcon className="size-5" />
          </Link>
          <Link
            href={`/${language}/cart`}
            aria-label={t.cart}
            className="bg-sun-soft text-heading relative flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <CartIcon className="size-5" />
            <CartCount className="absolute -top-1 -right-1" />
          </Link>
        </div>
        <div className="px-4 pb-3 sm:px-6 md:hidden">
          <SearchBox language={language} t={t} id="search" />
        </div>
        <nav
          aria-label={t.menu}
          className="border-line hidden border-t-2 md:block"
        >
          {/* Tablets: one row that scrolls sideways; from lg the hover menus. */}
          <ul className="text-heading no-scrollbar mx-auto flex w-full max-w-[1240px] items-center gap-1 overflow-x-auto px-4 py-2 text-sm font-bold whitespace-nowrap sm:px-6 lg:overflow-visible">
            <li>
              <Link
                href={`/${language}/categories`}
                className="bg-heading rounded-full px-4 py-2 text-white"
              >
                {st.allCategories}
              </Link>
            </li>
            {categories.slice(0, MENU_CATEGORIES).map((category, index) => (
              <li key={category.id} className="group relative">
                <Link href={category.href} className={menuLink}>
                  <span
                    aria-hidden
                    className={`size-2.5 rounded-full ${DOTS[index % DOTS.length]}`}
                  />
                  {category.name}
                </Link>
                {category.children.length > 0 && (
                  // Opens on hover and for the keyboard (from lg: on tablets
                  // the row scrolls, which would clip it).
                  <ul className="border-line invisible absolute top-full left-0 z-20 hidden max-h-[70vh] min-w-64 overflow-y-auto rounded-3xl border-2 bg-white p-2 font-semibold opacity-0 shadow-[var(--shadow-card)] transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 lg:block">
                    {category.children.map((child) => (
                      <li key={child.id}>
                        <Link
                          href={child.href}
                          className="hover:bg-surface block rounded-2xl px-3.5 py-2"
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
              <a href="#contact" className={menuLink}>
                {t.contact}
              </a>
            </li>
          </ul>
        </nav>
      </header>
    </>
  );
}
