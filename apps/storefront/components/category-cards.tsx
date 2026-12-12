import Image from 'next/image';
import Link from 'next/link';
import type { CategoryNode } from '@/lib/categories';

/** Links to categories, with their pictures where they have one. */
export function CategoryCards({ categories }: { categories: CategoryNode[] }) {
  if (categories.length === 0) return null;
  const pictures = categories.some((category) => category.image);
  if (!pictures) {
    return (
      <ul className="flex flex-wrap gap-2">
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={category.href}
              className="block rounded-full border border-neutral-300 px-4 py-1.5 text-sm hover:border-neutral-900"
            >
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      {categories.map((category) => (
        <li key={category.id}>
          <Link href={category.href} className="group block">
            <div className="relative aspect-square overflow-hidden rounded-lg bg-neutral-100">
              {category.image && (
                <Image
                  src={category.image.thumbnailUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="320px"
                  className="object-cover"
                />
              )}
            </div>
            <p className="mt-2 text-sm font-medium group-hover:underline">
              {category.name}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
