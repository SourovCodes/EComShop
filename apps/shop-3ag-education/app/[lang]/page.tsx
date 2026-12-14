import { ProductRail } from '@ecomshop/storefront/components/product-card';
import { SectionHeader } from '@ecomshop/storefront/components/section-header';
import { getCategories, getProducts } from '@ecomshop/storefront/lib/api';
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
import { CONTACT, phoneHref, SHOP_KEY } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';

// 3ag Education's start page, laid out for a phone first. It tells the
// shop's story between the ways into the catalog: a welcome, the promises,
// the categories as toy-coloured tiles, new products, why this shop, what
// is ready to ship, the brands, who they are and what they stand for, the
// team and how to reach them.

export function generateMetadata({
  params,
}: PageProps<'/[lang]'>): Promise<Metadata> {
  return pageTitle(SHOP_KEY, params);
}

const frame = 'mx-auto w-full max-w-[1240px] px-4 sm:px-6';
const section = `${frame} mt-12 md:mt-20`;
const eyebrow = 'text-primary text-sm font-extrabold tracking-wide uppercase';
const title =
  'font-heading text-heading mt-1 text-[1.75rem] leading-tight font-semibold sm:text-4xl';
/** A row that scrolls sideways on phones, snapping to each card. */
const rail =
  'no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6';

/** The toy box, in turn: a tile's background, and the dot or icon on it. */
const TOYS = [
  { soft: 'bg-sun-soft', strong: 'bg-sun' },
  { soft: 'bg-sky-soft', strong: 'bg-sky' },
  { soft: 'bg-leaf-soft', strong: 'bg-leaf' },
  { soft: 'bg-berry-soft', strong: 'bg-berry' },
  { soft: 'bg-grape-soft', strong: 'bg-grape' },
];
const toy = (index: number) => TOYS[index % TOYS.length];

const BENEFIT_ICONS: ReactNode[] = [
  <ShieldIcon key="experience" className="size-6" />,
  <SparkIcon key="valuable" className="size-6" />,
  <LeafIcon key="sustainable" className="size-6" />,
  <HeartIcon key="social" className="size-6" />,
];

/** How many top categories the start page shows as tiles. */
const HOME_CATEGORIES = 8;

/** A star, as on a sticker. */
function Star({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        d="m12 1.5 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.3l-6.3 3.6 1.5-7.1L1.8 8.9 9 8.1Z"
      />
    </svg>
  );
}

/** A story: a picture beside (on phones above) its text, long parts folded. */
function Story({
  image,
  imageAlt,
  heading,
  paragraphs,
  more,
  less,
  tint,
  flip = false,
}: {
  image: string;
  imageAlt: string;
  heading: string;
  paragraphs: string[];
  /** The label of the fold with every paragraph after the first. */
  more: string;
  /** Its label while open. */
  less: string;
  /** The colour behind the picture. */
  tint: string;
  /** Picture on the right on large screens. */
  flip?: boolean;
}) {
  const [first, ...rest] = paragraphs;
  return (
    <div className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
      <div
        className={`relative aspect-[4/3] overflow-hidden rounded-[2rem] ${tint} ${flip ? 'md:order-2' : ''}`}
      >
        <Image
          src={image}
          alt={imageAlt}
          fill
          sizes="(min-width: 768px) 580px, 100vw"
          className="object-cover"
        />
      </div>
      <div>
        <h3 className="font-heading text-heading text-2xl leading-tight font-semibold sm:text-3xl">
          {heading}
        </h3>
        <p className="mt-3 text-[17px] leading-relaxed">{first}</p>
        {rest.length > 0 && (
          <details className="group mt-4 [&_summary::-webkit-details-marker]:hidden">
            {/* Stays in place when open, so it can be folded again. */}
            <summary className="btn-block text-heading inline-flex h-11 cursor-pointer list-none items-center gap-2 rounded-full bg-white px-5 text-[15px] font-extrabold">
              <span className="group-open:hidden">{more}</span>
              <span className="hidden group-open:inline">{less}</span>
              <ArrowIcon className="size-4 rotate-90 transition-transform group-open:-rotate-90" />
            </summary>
            <div className="mt-4 space-y-3 text-[17px] leading-relaxed">
              {rest.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

async function HomePageContent({ params }: PageProps<'/[lang]'>) {
  const context = await pageContext(SHOP_KEY, params);
  const { shop, language, t } = context;
  const st = shopTexts(language);
  const [categories, newest, inStock] = await Promise.all([
    getCategories(shop.id),
    getProducts(shop.id, { limit: 10, sort: 'newest' }),
    getProducts(shop.id, { limit: 10, inStock: true }),
  ]);
  const { roots } = categoryTree(categories, language);
  return (
    <main className="overflow-x-clip pb-4">
      {/* Welcome: on phones the words first, the picture under them. */}
      <section className={`${frame} pt-4 md:pt-8`}>
        <div className="bg-sun-soft relative grid overflow-hidden rounded-[2rem] md:grid-cols-[1.05fr_1fr] md:items-center md:rounded-[2.5rem]">
          <Star className="float text-sun absolute top-5 right-6 size-9 [--turn:12deg] md:top-8 md:right-auto md:left-[47%] md:size-12" />
          <span
            aria-hidden
            className="float bg-sky absolute bottom-[46%] left-5 size-4 rounded-full [animation-delay:1s] md:bottom-10 md:left-10 md:size-6"
          />
          <div className="relative px-6 pt-8 pb-6 sm:px-10 md:py-14 md:pl-14">
            <p className="bg-berry inline-flex -rotate-2 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-extrabold text-white">
              <HeartIcon className="size-4" />
              {knowHow.facts[3]}
            </p>
            <h1 className="font-heading text-heading mt-4 text-[2.4rem] leading-[1.05] font-semibold sm:text-5xl lg:text-6xl">
              {hero.title}
            </h1>
            <p className="mt-4 max-w-md text-[17px] leading-relaxed">
              {hero.text}
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href={`/${language}/products`}
                className="btn-block btn-block-primary bg-primary hover:bg-primary-strong inline-flex h-14 items-center justify-center gap-2 rounded-full px-7 text-lg font-extrabold text-white"
              >
                {hero.button}
                <ArrowIcon className="size-5" />
              </Link>
              <Link
                href={`/${language}/categories`}
                className="btn-block text-heading inline-flex h-14 items-center justify-center rounded-full bg-white px-7 text-lg font-extrabold"
              >
                {st.allCategories}
              </Link>
            </div>
          </div>
          <div className="relative mx-4 mb-4 aspect-[4/3] overflow-hidden rounded-[1.75rem] md:m-6 md:aspect-auto md:h-[26rem] md:rounded-[2rem]">
            <Image
              src="/images/hero.jpg"
              alt={hero.imageAlt}
              fill
              priority
              sizes="(min-width: 768px) 560px, 100vw"
              className="object-cover"
            />
            <Image
              src="/images/swiss-didac.webp"
              alt={hero.badgeAlt}
              width={150}
              height={60}
              className="absolute bottom-3 left-3 h-10 w-auto rounded-xl bg-white p-1.5"
            />
          </div>
        </div>
      </section>

      {/* The promises, as stickers. */}
      <section aria-label={knowHow.title} className={`${frame} mt-5`}>
        <ul className={`${rail} md:grid md:grid-cols-4 md:overflow-visible`}>
          {knowHow.facts.map((fact, index) => (
            <li
              key={fact}
              className={`text-heading flex shrink-0 snap-start items-center gap-2.5 rounded-full py-2 pr-5 pl-2 font-extrabold whitespace-nowrap ${toy(index).soft}`}
            >
              <span
                className={`flex size-9 items-center justify-center rounded-full text-white ${toy(index).strong}`}
              >
                <CheckIcon className="size-5" />
              </span>
              {fact}
            </li>
          ))}
        </ul>
      </section>

      {roots.length > 0 && (
        <section aria-labelledby="home-categories" className={section}>
          <SectionHeader
            id="home-categories"
            title={st.discoverCategories}
            link={{ href: `/${language}/categories`, label: t.seeAll }}
          />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {roots.slice(0, HOME_CATEGORIES).map((category, index) => (
              <li key={category.id}>
                <Link
                  href={category.href}
                  className={`group text-heading relative flex h-28 flex-col justify-between overflow-hidden rounded-3xl p-4 transition-transform active:scale-[0.97] sm:h-32 ${toy(index).soft}`}
                >
                  <span className="font-heading text-lg leading-tight font-semibold break-words hyphens-auto">
                    {category.name}
                  </span>
                  {category.image ? (
                    <Image
                      src={category.image.thumbnailUrl}
                      alt=""
                      width={96}
                      height={96}
                      unoptimized
                      className="absolute -right-2 -bottom-2 size-20 rounded-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className={`absolute -right-5 -bottom-5 size-20 rounded-full opacity-70 transition-transform group-hover:scale-110 ${toy(index).strong}`}
                    />
                  )}
                  <span className="relative flex size-8 items-center justify-center rounded-full bg-white">
                    <ArrowIcon className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {newest && newest.items.length > 0 && (
        <section aria-labelledby="home-new" className={section}>
          <SectionHeader
            id="home-new"
            title={st.newInShop}
            link={{
              href: `/${language}/products?sort=newest`,
              label: t.allNProducts(newest.total),
            }}
          />
          <ProductRail context={context} products={newest.items} />
        </section>
      )}

      {/* Why this shop: four pictures with a promise each. */}
      <section aria-labelledby="home-benefits" className={section}>
        <p className={eyebrow}>{benefits.label}</p>
        <h2 id="home-benefits" className={title}>
          {benefits.title}
        </h2>
        <ul
          className={`${rail} mt-5 lg:grid lg:grid-cols-4 lg:overflow-visible`}
        >
          {benefits.items.map((item, index) => (
            <li
              key={item.title}
              className={`w-[72%] shrink-0 snap-start overflow-hidden rounded-3xl sm:w-[42%] lg:w-auto ${toy(index).soft}`}
            >
              <div className="relative aspect-[4/3]">
                <Image
                  src={item.image}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 290px, 72vw"
                  className="object-cover"
                />
                <span
                  className={`absolute -bottom-5 left-4 flex size-11 items-center justify-center rounded-full text-white ring-4 ring-white ${toy(index).strong}`}
                >
                  {BENEFIT_ICONS[index]}
                </span>
              </div>
              <div className="px-4 pt-8 pb-5">
                <h3 className="font-heading text-heading text-xl font-semibold">
                  {item.title}
                </h3>
                <p className="mt-1 leading-snug">{item.text}</p>
              </div>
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

      {/* The brands, each with its story. */}
      <section aria-labelledby="home-brands" className={section}>
        <p className={eyebrow}>{topBrands.label}</p>
        <h2 id="home-brands" className={title}>
          {topBrands.title}
        </h2>
        <p className="mt-3 max-w-2xl text-[17px] leading-relaxed">
          {topBrands.text}
        </p>
        <ul
          className={`${rail} mt-5 lg:grid lg:grid-cols-5 lg:overflow-visible`}
        >
          {topBrands.items.map((brand) => (
            <li
              key={brand.name}
              className="border-line w-[66%] shrink-0 snap-start overflow-hidden rounded-3xl border-2 bg-white sm:w-[38%] lg:w-auto"
            >
              <div className="relative aspect-[4/3]">
                <Image
                  src={brand.image}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 230px, 66vw"
                  className="object-cover"
                />
              </div>
              <div className="p-4">
                <h3 className="font-heading text-heading text-lg font-semibold">
                  {brand.name}
                </h3>
                <p className="text-muted mt-1 text-sm leading-snug">
                  {brand.text}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Who they are and what they stand for. */}
      <section
        aria-labelledby="home-story"
        className="bg-surface mt-12 md:mt-20"
      >
        <div className={`${frame} space-y-12 py-12 md:space-y-20 md:py-20`}>
          <div>
            <p className={eyebrow}>{st.ourStory}</p>
            <h2 id="home-story" className={title}>
              {knowHow.title}
            </h2>
            <p className="mt-3 max-w-2xl text-[17px] leading-relaxed">
              {knowHow.text}
            </p>
          </div>
          <Story
            image="/images/zukunft.jpg"
            imageAlt={future.imageAlt}
            heading={future.title}
            paragraphs={future.paragraphs}
            more={st.readMore}
            less={st.readLess}
            tint="bg-sky-soft"
          />
          <Story
            image="/images/entwicklung.webp"
            imageAlt={development.imageAlt}
            heading={development.title}
            paragraphs={development.paragraphs}
            more={st.readMore}
            less={st.readLess}
            tint="bg-leaf-soft"
            flip
          />
        </div>
      </section>

      {/* The team, and how to reach them. */}
      <section aria-labelledby="home-team" className={section}>
        <div className="bg-grape-soft rounded-[2rem] px-5 py-8 sm:p-10 md:rounded-[2.5rem]">
          <div className="md:flex md:items-end md:justify-between md:gap-10">
            <div>
              <p className={eyebrow}>{team.label}</p>
              <h2 id="home-team" className={title}>
                {team.title}
              </h2>
              <p className="mt-3 max-w-xl text-[17px] leading-relaxed">
                {team.text}
              </p>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row md:mt-0 md:shrink-0">
              <a
                href={phoneHref(CONTACT.phone)}
                className="btn-block btn-block-primary bg-primary hover:bg-primary-strong inline-flex h-14 items-center justify-center gap-2 rounded-full px-7 text-lg font-extrabold text-white"
              >
                <PhoneIcon className="size-5" />
                {CONTACT.phone}
              </a>
              <a
                href={`mailto:${CONTACT.email}`}
                className="btn-block text-heading inline-flex h-14 items-center justify-center gap-2 rounded-full bg-white px-7 text-lg font-extrabold"
              >
                <MailIcon className="size-5" />
                {st.writeEmail}
              </a>
            </div>
          </div>
          <ul className="mt-8 grid grid-cols-3 gap-3 sm:gap-5">
            {team.people.map((person, index) => (
              <li
                key={person.name}
                className="rounded-3xl bg-white px-2 py-4 text-center sm:py-6"
              >
                <Image
                  src={person.image}
                  alt=""
                  width={112}
                  height={112}
                  className={`mx-auto size-16 rounded-full object-cover ring-4 sm:size-28 ${['ring-sun', 'ring-sky', 'ring-berry'][index % 3]}`}
                />
                <p className="font-heading text-heading mt-3 text-base leading-tight font-semibold sm:text-xl">
                  {person.name}
                </p>
                <p className="text-muted text-xs font-bold sm:text-sm">
                  {person.role}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}

/** While the catalog loads: the shapes of the page, no jump when it lands. */
function HomeSkeleton() {
  return (
    <div aria-busy className={`${frame} animate-pulse pt-4 md:pt-8`}>
      <div className="bg-surface aspect-[4/5] rounded-[2rem] md:aspect-[21/8]" />
      <div className="mt-5 flex gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="bg-surface h-12 w-40 rounded-full" />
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
