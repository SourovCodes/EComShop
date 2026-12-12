import Image from 'next/image';
import Link from 'next/link';
import type { CategoryNode } from '../lib/categories';

// Soft tints for categories without a picture, picked by position so a
// row of them doesn't look like one grey block.
const TINTS = [
  'bg-[#fdebdc]',
  'bg-[#e4f1dc]',
  'bg-[#ddebf8]',
  'bg-[#efe4f6]',
  'bg-[#fdf2cf]',
  'bg-[#f8e1e1]',
];

function Picture({
  category,
  index,
  className,
}: {
  category: CategoryNode;
  index: number;
  className: string;
}) {
  return (
    <span
      className={`relative flex items-center justify-center overflow-hidden ${category.image ? 'bg-surface' : TINTS[index % TINTS.length]} ${className}`}
    >
      {category.image ? (
        <Image
          src={category.image.thumbnailUrl}
          alt=""
          fill
          unoptimized
          sizes="160px"
          className="object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="font-heading text-heading/70 text-xl font-bold"
        >
          {category.name.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

/**
 * Categories as round pictures with their names: one row that scrolls
 * sideways on phones, wrapping on large screens.
 */
export function CategoryCircles({
  categories,
}: {
  categories: CategoryNode[];
}) {
  if (categories.length === 0) return null;
  // Until pictures are uploaded: the names as a row of large chips.
  if (!categories.some((category) => category.image)) {
    return (
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
        {categories.map((category, index) => (
          <li key={category.id} className="shrink-0">
            <Link
              href={category.href}
              className="text-heading ring-line hover:ring-heading inline-flex items-center gap-2.5 rounded-full bg-white py-2 pr-4 pl-2 text-sm font-medium whitespace-nowrap ring-1 transition"
            >
              <span
                aria-hidden
                className={`text-heading/70 flex size-7 items-center justify-center rounded-full text-xs font-bold ${TINTS[index % TINTS.length]}`}
              >
                {category.name.slice(0, 1).toUpperCase()}
              </span>
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
      {categories.map((category, index) => (
        <li key={category.id} className="w-20 shrink-0 snap-start sm:w-24">
          <Link href={category.href} className="group block text-center">
            <Picture
              category={category}
              index={index}
              className="ring-line mx-auto size-16 rounded-full ring-1 transition group-hover:ring-2 group-hover:ring-[var(--color-primary)] sm:size-20"
            />
            <span className="text-heading mt-2 line-clamp-2 block text-xs leading-tight font-medium break-words hyphens-auto">
              {category.name}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Categories as square tiles in a grid (the categories page). */
export function CategoryTiles({ categories }: { categories: CategoryNode[] }) {
  if (categories.length === 0) return null;
  // Until pictures are uploaded, plain rows read better than letter tiles.
  if (!categories.some((category) => category.image)) {
    return (
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={category.href}
              className="text-heading ring-line hover:ring-heading flex h-full items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-3 text-sm font-medium ring-1 transition"
            >
              <span className="min-w-0 break-words hyphens-auto">
                {category.name}
              </span>
              <svg
                aria-hidden
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-muted size-4 shrink-0"
              >
                <path d="m8 5 5 5-5 5" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">
      {categories.map((category, index) => (
        <li key={category.id}>
          <Link href={category.href} className="group block text-center">
            <Picture
              category={category}
              index={index}
              className="aspect-square w-full rounded-2xl transition-transform group-hover:scale-[1.02]"
            />
            <span className="text-heading mt-2 line-clamp-2 block text-[13px] leading-tight font-medium break-words hyphens-auto">
              {category.name}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Links to categories as chips in one row that scrolls sideways on phones
 * (a list's subcategories). `current` marks the one shown.
 */
export function CategoryChips({
  categories,
  current,
  first,
}: {
  categories: CategoryNode[];
  current?: string;
  /** A chip before them, e.g. "All products". */
  first?: { href: string; label: string; current: boolean };
}) {
  if (categories.length === 0) return null;
  const chip = (active: boolean) =>
    `inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${active ? 'bg-heading text-white' : 'bg-white text-heading ring-1 ring-line hover:ring-[var(--color-heading)]'}`;
  return (
    <ul className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
      {first && (
        <li className="shrink-0">
          <Link
            href={first.href}
            aria-current={first.current ? 'page' : undefined}
            className={chip(first.current)}
          >
            {first.label}
          </Link>
        </li>
      )}
      {categories.map((category) => (
        <li key={category.id} className="shrink-0">
          <Link
            href={category.href}
            aria-current={category.id === current ? 'page' : undefined}
            className={chip(category.id === current)}
          >
            {category.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
