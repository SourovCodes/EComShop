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
  const title = 'mb-4 text-sm font-semibold text-white';
  const link = 'hover:text-white';
  return (
    <footer
      id="contact"
      className="bg-heading mt-16 scroll-mt-24 text-sm text-white/70 md:mt-24"
    >
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] md:py-16">
        <div>
          <span className="inline-block rounded-xl bg-white px-3 py-2">
            <Image
              src="/images/logo.png"
              alt={shop.name}
              width={500}
              height={130}
              className="h-8 w-auto"
            />
          </span>
          <p lang="de" className="mt-4 max-w-sm leading-relaxed">
            Dusyma und die Spielzeug3 AG: pädagogisch wertvolle Produkte für
            Krippe, Kindergarten, Hort und Schule.
          </p>
          <Image
            src="/images/swiss-didac.webp"
            alt="Mitglied im Swiss Didac Verband"
            width={150}
            height={60}
            className="mt-5 h-10 w-auto rounded bg-white p-1"
          />
        </div>
        <div>
          <h2 className={title}>{st.contactUs}</h2>
          <ul className="space-y-3">
            {contact.phone && (
              <li>
                <a
                  href={phoneHref(contact.phone)}
                  className={`${link} flex gap-3`}
                >
                  <PhoneIcon className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {contact.phone}
                    {contact.phoneHours && (
                      <span className="block text-xs text-white/50">
                        {contact.phoneHours}
                      </span>
                    )}
                  </span>
                </a>
              </li>
            )}
            {contact.email && (
              <li>
                <a
                  href={`mailto:${contact.email}`}
                  className={`${link} flex gap-3`}
                >
                  <MailIcon className="mt-0.5 size-4 shrink-0" />
                  {contact.email}
                </a>
              </li>
            )}
            {contact.address && (
              <li>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`}
                  rel="noopener"
                  className={`${link} flex gap-3`}
                >
                  <PinIcon className="mt-0.5 size-4 shrink-0" />
                  {contact.address}
                </a>
              </li>
            )}
          </ul>
        </div>
        <div>
          <h2 className={title}>{st.shopLinks}</h2>
          <ul className="space-y-3">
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
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap justify-between gap-2 px-4 py-5 text-xs text-white/50 sm:px-6">
          <span>{st.copyright}</span>
          {shop.pricesShown && (
            <span>{t.pricesNote(shop.pricesIncludeVat)}</span>
          )}
        </div>
      </div>
    </footer>
  );
}
