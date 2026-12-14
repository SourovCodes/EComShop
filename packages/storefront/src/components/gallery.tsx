'use client';

import type { StorefrontProductImage } from '@ecomshop/shared';
import Image from 'next/image';
import { useRef, useState } from 'react';

/**
 * A product's images. On phones one row to swipe through (CSS scroll
 * snapping, dots below); from tablets up, thumbnails to pick from too.
 */
export function Gallery({
  images,
  name,
  showLabel,
}: {
  images: StorefrontProductImage[];
  name: string;
  /** What a thumbnail's button is called, with {n} for its number. */
  showLabel: string;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(0);
  if (images.length === 0) {
    return <div className="rounded-card bg-surface aspect-square" />;
  }
  const show = (index: number) => {
    const element = track.current;
    if (!element) return;
    element.scrollTo({ left: index * element.clientWidth, behavior: 'smooth' });
  };
  return (
    <div>
      <ul
        ref={track}
        onScroll={(event) => {
          const element = event.currentTarget;
          setShown(Math.round(element.scrollLeft / element.clientWidth));
        }}
        className="no-scrollbar rounded-card bg-surface flex snap-x snap-mandatory overflow-x-auto"
      >
        {images.map((image, index) => (
          <li
            key={image.url}
            className="relative aspect-square w-full shrink-0 snap-center"
          >
            <Image
              src={image.url}
              alt={image.alt || (index === 0 ? name : '')}
              fill
              priority={index === 0}
              sizes="(min-width: 768px) 560px, 100vw"
              className="object-contain p-4 mix-blend-multiply sm:p-6"
            />
          </li>
        ))}
      </ul>
      {images.length > 1 && (
        <>
          <div
            aria-hidden
            className="mt-3 flex justify-center gap-1.5 md:hidden"
          >
            {images.map((image, index) => (
              <span
                key={image.url}
                className={`h-1.5 rounded-full transition-all ${index === shown ? 'bg-heading w-5' : 'bg-line w-1.5'}`}
              />
            ))}
          </div>
          <ul className="mt-3 hidden grid-cols-6 gap-2 md:grid">
            {images.map((item, index) => (
              <li key={item.url}>
                <button
                  type="button"
                  onClick={() => show(index)}
                  aria-label={showLabel.replace('{n}', String(index + 1))}
                  aria-pressed={index === shown}
                  className={`bg-surface relative block aspect-square w-full overflow-hidden rounded-xl ring-2 transition ${index === shown ? 'ring-heading' : 'ring-transparent hover:ring-[var(--color-line)]'}`}
                >
                  <Image
                    src={item.thumbnailUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="96px"
                    className="object-contain p-1.5 mix-blend-multiply"
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
