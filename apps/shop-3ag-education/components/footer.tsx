import type { StorefrontShop } from '@ecomshop/shared';
import type { Language, Texts } from '@ecomshop/storefront/lib/i18n';
import Image from 'next/image';
import Link from 'next/link';
import { phoneHref, type Contact } from '@/lib/shop';
import type { ShopTexts } from '@/lib/texts';
import { MailIcon, PhoneIcon, PinIcon } from './icons';

/** 3ag Education's footer: who they are, how to reach them, the shop. */
export function Footer({
  shop,
  contact,
  language,
  t,
  st,
}: {
  shop: StorefrontShop;
  contact: Contact;
  language: Language;
  t: Texts;
  st: ShopTexts;
}) {
  const title = 'font-heading mb-4 text-lg font-semibold text-white';
  const row =
    'flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 font-semibold text-white hover:bg-white/15';
  const link = 'hover:text-white';
  return (
    <footer
      id="contact"
      className="mt-16 scroll-mt-[var(--header-height)] md:mt-24"
    >
      {/* A wavy edge, like a line a child drew. */}
      <svg
        aria-hidden
        viewBox="0 0 1200 60"
        preserveAspectRatio="none"
        className="text-heading block h-8 w-full md:h-12"
      >
        <path
          fill="currentColor"
          d="M0 60V30c100-40 200-40 300 0s200 40 300 0 200-40 300 0 200 40 300 0v30Z"
        />
      </svg>
      <div className="bg-heading text-[15px] text-white/75">
        <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-4 pt-8 pb-12 sm:px-6 md:grid-cols-[1.3fr_1.2fr_0.8fr] md:pb-16">
          <div>
            <span className="inline-block rounded-2xl bg-white px-4 py-2.5">
              <Image
                src="/images/logo.png"
                alt={shop.name}
                width={500}
                height={130}
                className="h-9 w-auto"
              />
            </span>
            <p className="mt-4 max-w-sm leading-relaxed">
              Dusyma und die Spielzeug3 AG: pädagogisch wertvolle Produkte für
              Krippe, Kindergarten, Hort und Schule.
            </p>
            <Image
              src="/images/swiss-didac.webp"
              alt="Mitglied im Swiss Didac Verband"
              width={150}
              height={60}
              className="mt-5 h-11 w-auto rounded-xl bg-white p-1.5"
            />
          </div>
          <div>
            <h2 className={title}>{st.contactUs}</h2>
            <ul className="space-y-2.5">
              <li>
                <a href={phoneHref(contact.phone)} className={row}>
                  <PhoneIcon className="text-sun size-5 shrink-0" />
                  <span>
                    {contact.phone}
                    <span className="block text-xs font-normal text-white/60">
                      {contact.phoneHours}
                    </span>
                  </span>
                </a>
              </li>
              <li>
                <a href={`mailto:${contact.email}`} className={row}>
                  <MailIcon className="text-sky size-5 shrink-0" />
                  {contact.email}
                </a>
              </li>
              <li>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`}
                  rel="noopener"
                  className={row}
                >
                  <PinIcon className="text-berry size-5 shrink-0" />
                  {contact.address}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h2 className={title}>{st.shopLinks}</h2>
            <ul className="space-y-3 font-semibold">
              <li>
                <Link className={link} href={`/${language}/products`}>
                  {t.allProducts}
                </Link>
              </li>
              <li>
                <Link className={link} href={`/${language}/categories`}>
                  {t.categories}
                </Link>
              </li>
              <li>
                <Link className={link} href={`/${language}/products?stock=1`}>
                  {st.inStockNow}
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex w-full max-w-[1240px] flex-wrap justify-between gap-2 px-4 py-5 text-xs text-white/55 sm:px-6">
            <span>
              {st.copyright} · {st.madeWithLove}
            </span>
            {shop.pricesShown && (
              <span>{t.pricesNote(shop.pricesIncludeVat)}</span>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
