'use client';

import { useState } from 'react';
import { cn } from 'cn';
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
  // An index from another product's pictures (if the gallery is reused) falls
  // back to the last picture rather than none.
  const selected = Math.min(index, images.length - 1);
  const current = images[selected];
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-square overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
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
          <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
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
                aria-current={i === selected}
                className={cn(
                  'size-16 overflow-hidden rounded-lg bg-card ring-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:size-20',
                  i === selected
                    ? 'ring-2 ring-primary'
                    : 'ring-foreground/10 hover:ring-foreground/30',
                )}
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
