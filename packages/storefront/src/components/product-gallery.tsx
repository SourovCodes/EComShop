'use client';

import { useState } from 'react';
import type { StorefrontProductImage } from '@ecomshop/shared';

/** The main picture, with thumbnails to switch between several. */
export function ProductGallery({
  images,
  name,
  noImage,
}: {
  images: StorefrontProductImage[];
  name: string;
  noImage: string;
}) {
  const [index, setIndex] = useState(0);
  const current = images[index];
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-square overflow-hidden rounded-3xl bg-white ring-1 ring-stone-200">
        {current ? (
          // oxlint-disable-next-line nextjs/no-img-element -- images come from the API's media host
          <img
            src={current.url}
            alt={current.alt || name}
            width={current.width}
            height={current.height}
            className="size-full object-contain p-6"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-stone-400">
            {noImage}
          </div>
        )}
      </div>
      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image, i) => (
            <li key={image.url} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`${i + 1} / ${images.length}`}
                aria-current={i === index}
                className={`size-16 overflow-hidden rounded-xl bg-white ring-2 transition sm:size-20 ${i === index ? 'ring-brand' : 'ring-stone-200 hover:ring-stone-400'}`}
              >
                {/* oxlint-disable-next-line nextjs/no-img-element -- thumbnails from the API's media host */}
                <img
                  src={image.thumbnailUrl}
                  alt=""
                  className="size-full object-contain p-1"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
