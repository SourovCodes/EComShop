import { CategoryCircles } from '@ecomshop/storefront/components/category-cards';
import { ProductRail } from '@ecomshop/storefront/components/product-card';
import { SectionHeader } from '@ecomshop/storefront/components/section-header';
import {
  getCategories,
  getManufacturers,
  getProducts,
} from '@ecomshop/storefront/lib/api';
import { categoryTree } from '@ecomshop/storefront/lib/categories';
import { pageContext, pageTitle } from '@ecomshop/storefront/lib/page';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import {
  ArrowIcon,
  CheckIcon,
  HeartIcon,
  LeafIcon,
  MailIcon,
  PhoneIcon,
  ShieldIcon,
  SparkIcon,
} from '@/components/icons';
import {
  benefits,
  development,
  future,
  hero,
  knowHow,
  team,
  topBrands,
} from '@/content/home';
import { SHOP_KEY, shopSettings } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';

// 3ag Education's start page, phone first. The shop comes first: a short
// welcome, the categories, products and brands; then why buy here, who
// they are and how to reach them. Marketing texts (content/home.ts) are
// German in every language.

export function generateMetadata({
  params,
}: PageProps<'/[lang]'>): Promise<Metadata> {
  return pageTitle(SHOP_KEY, params);
}

const frame = 'mx-auto w-full max-w-[1240px] px-4 sm:px-6';
const section = `${frame} mt-10 md:mt-16`;

/** The same letters and digits only, so "Tiger Media" finds "tigermedia". */
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

const BENEFIT_ICONS: ReactNode[] = [
  <ShieldIcon key="experience" className="size-5" />,
  <SparkIcon key="valuable" className="size-5" />,
  <LeafIcon key="sustainable" className="size-5" />,
  <HeartIcon key="social" className="size-5" />,
];

async function HomePageContent({ params }: PageProps<'/[lang]'>) {
  const context = await pageContext(SHOP_KEY, params);
  const { shop, language, t } = context;
  const st = shopTexts(language);
  const settings = shopSettings(shop);
  const [categories, newest, inStock, manufacturers] = await Promise.all([
    getCategories(shop.id, language),
    getProducts(shop.id, language, { limit: 10 }),
    getProducts(shop.id, language, { limit: 10, inStock: true }),
    getManufacturers(shop.id),
  ]);
  const { roots } = categoryTree(categories, language);
  const brandHref = (name: string) => {
    const brand = manufacturers.find(
      (made) => plain(made.name) === plain(name),
    );
    return brand ? `/${language}/brands/${brand.id}` : `/${language}/brands`;
  };
  const phone = settings.phone.replace(/[^\d+]/g, '');
  return (
    <main className="pb-4">
      {/* Welcome: text first on phones, the picture beside it on large screens. */}
      <section lang="de" className={`${frame} pt-4 md:pt-8`}>
        <div className="rounded-card bg-primary-soft grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
          <div className="order-2 flex flex-col justify-center px-5 pt-5 pb-6 sm:px-8 md:order-1 md:py-12 lg:px-12">
            <h1 className="font-heading text-heading text-[26px] leading-[1.15] font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              {hero.title}
            </h1>
            <p className="text-body mt-2.5 line-clamp-3 max-w-md text-[15px] leading-relaxed sm:line-clamp-none sm:text-base">
              {hero.text}
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <Link
                href={`/${language}/products`}
                className="bg-primary hover:bg-primary-strong inline-flex h-11 items-center gap-2 rounded-full px-5 text-[15px] font-semibold whitespace-nowrap text-white transition-colors sm:h-12 sm:px-6"
              >
                {hero.button}
                <ArrowIcon className="size-5" />
              </Link>
              <Link
                href={`/${language}/categories`}
                className="text-heading ring-heading/15 hover:ring-heading hidden h-11 items-center rounded-full bg-white px-5 text-[15px] font-semibold whitespace-nowrap ring-1 transition sm:inline-flex sm:h-12 sm:px-6"
              >
                {t.categories}
              </Link>
            </div>
            <Image
              src="/images/swiss-didac.webp"
              alt={hero.badgeAlt}
              width={150}
              height={60}
              className="mt-5 hidden h-9 w-auto self-start mix-blend-multiply sm:block"
            />
          </div>
          <div className="relative order-1 aspect-[2/1] sm:aspect-[16/9] md:order-2 md:aspect-auto md:min-h-[26rem]">
            <Image
              src="/images/hero.jpg"
              alt={hero.imageAlt}
              fill
              priority
              sizes="(min-width: 768px) 560px, 100vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {roots.length > 0 && (
        <section aria-labelledby="home-categories" className={section}>
          <SectionHeader
            id="home-categories"
            title={t.categories}
            link={{ href: `/${language}/categories`, label: t.seeAll }}
          />
          <CategoryCircles categories={roots} />
        </section>
      )}

      {newest && newest.items.length > 0 && (
        <section aria-labelledby="home-new" className={section}>
          <SectionHeader
            id="home-new"
            title={st.newInShop}
            link={{
              href: `/${language}/products`,
              label: t.allNProducts(newest.total),
            }}
          />
          <ProductRail context={context} products={newest.items} />
        </section>
      )}

      <section lang="de" aria-label={benefits.title} className={section}>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {benefits.items.map((item, index) => (
            <li
              key={item.title}
              className="rounded-card ring-line bg-white p-4 ring-1 sm:p-5"
            >
              <span className="bg-primary-soft text-primary flex size-10 items-center justify-center rounded-full">
                {BENEFIT_ICONS[index]}
              </span>
              <h2 className="text-heading mt-3 font-semibold">{item.title}</h2>
              <p className="text-muted mt-1 text-[13px] leading-snug">
                {item.text}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {inStock && inStock.items.length > 0 && (
        <section aria-labelledby="home-stock" className={section}>
          <SectionHeader
            id="home-stock"
            title={st.inStockNow}
            link={{ href: `/${language}/products?stock=1`, label: t.seeAll }}
          />
          <ProductRail context={context} products={inStock.items} />
        </section>
      )}

      <section aria-labelledby="home-brands" className={section}>
        <SectionHeader
          id="home-brands"
          title={st.topBrands}
          link={{ href: `/${language}/brands`, label: st.allBrands }}
        />
        <ul
          lang="de"
          className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0"
        >
          {topBrands.items.map((brand) => (
            <li
              key={brand.name}
              className="w-[62%] shrink-0 snap-start sm:w-[38%] lg:w-auto"
            >
              <Link
                href={brandHref(brand.name)}
                className="group rounded-card ring-line hover:shadow-card block h-full overflow-hidden bg-white ring-1 transition-shadow"
              >
                <div className="relative aspect-[4/3] overflow-hidden">
                  <Image
                    src={brand.image}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 230px, 62vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-4">
                  <h3 className="text-heading font-semibold">{brand.name}</h3>
                  <p className="text-muted mt-1 line-clamp-2 text-[13px] leading-snug">
                    {brand.text}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section
        lang="de"
        aria-labelledby="home-about"
        className={`${section} grid items-center gap-6 md:grid-cols-2 md:gap-12`}
      >
        <div className="rounded-card bg-surface relative aspect-[4/3] overflow-hidden">
          <Image
            src="/images/know-how.webp"
            alt={knowHow.imageAlt}
            fill
            sizes="(min-width: 768px) 560px, 100vw"
            className="object-contain p-4"
          />
        </div>
        <div>
          <p className="text-primary text-xs font-semibold tracking-wider uppercase">
            {st.aboutUs}
          </p>
          <h2
            id="home-about"
            className="font-heading text-heading mt-2 text-2xl font-bold tracking-tight sm:text-3xl"
          >
            {knowHow.title}
          </h2>
          <p className="text-body mt-3 leading-relaxed">{knowHow.text}</p>
          <ul className="mt-5 grid grid-cols-2 gap-3 text-sm">
            {knowHow.facts.map((fact) => (
              <li key={fact} className="text-heading flex items-center gap-2">
                <CheckIcon className="text-success size-5 shrink-0" />
                {fact}
              </li>
            ))}
          </ul>
          <details className="group mt-6 [&_summary::-webkit-details-marker]:hidden">
            <summary className="text-primary hover:text-primary-strong inline-flex cursor-pointer list-none items-center gap-1 text-sm font-semibold">
              {st.moreAboutUs}
              <svg
                aria-hidden
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="size-4 transition-transform group-open:rotate-180"
              >
                <path d="m5 8 5 5 5-5" />
              </svg>
            </summary>
            <div className="text-body mt-4 space-y-3 text-sm leading-relaxed">
              <h3 className="text-heading font-semibold">{future.title}</h3>
              {future.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <h3 className="text-heading pt-2 font-semibold">
                {development.title}
              </h3>
              {development.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </details>
        </div>
      </section>

      <section aria-labelledby="home-contact" className={section}>
        <div className="rounded-card bg-surface flex flex-col gap-6 p-6 sm:p-8 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <ul lang="de" className="flex shrink-0 -space-x-3">
              {team.people.map((person) => (
                <li key={person.name}>
                  <Image
                    src={person.image}
                    alt={`${person.name}, ${person.role}`}
                    title={`${person.name}, ${person.role}`}
                    width={56}
                    height={56}
                    className="ring-surface size-14 rounded-full bg-white object-cover ring-4"
                  />
                </li>
              ))}
            </ul>
            <div>
              <h2
                id="home-contact"
                className="font-heading text-heading text-lg font-bold tracking-tight sm:text-xl"
              >
                {st.questionsTitle}
              </h2>
              <p className="text-muted mt-1 max-w-lg text-sm">
                {st.questionsText}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row md:shrink-0">
            {settings.phone && (
              <a
                href={`tel:${phone}`}
                className="bg-primary hover:bg-primary-strong inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white transition-colors"
              >
                <PhoneIcon className="size-5" />
                {settings.phone}
              </a>
            )}
            {settings.email && (
              <a
                href={`mailto:${settings.email}`}
                className="text-heading ring-line hover:ring-heading inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold ring-1 transition"
              >
                <MailIcon className="size-5" />
                {st.writeEmail}
              </a>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

/** While the catalog loads: the shapes of the page, no jump when it lands. */
function HomeSkeleton() {
  return (
    <div aria-busy className={`${frame} animate-pulse pt-4 md:pt-8`}>
      <div className="rounded-card bg-surface aspect-[4/5] md:aspect-[21/8]" />
      <div className="mt-10 flex gap-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="bg-surface size-16 rounded-full" />
        ))}
      </div>
    </div>
  );
}

// The page reads the catalog, known only per request.
export default function HomePage(props: PageProps<'/[lang]'>) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomePageContent {...props} />
    </Suspense>
  );
}
