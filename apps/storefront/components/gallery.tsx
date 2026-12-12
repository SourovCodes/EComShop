'use client';

import type { StorefrontProductImage } from '@ecomshop/shared';
import Image from 'next/image';
import { useState } from 'react';

/** A product's images: one large, the others to pick below it. */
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
  const [shown, setShown] = useState(0);
  const image = images[shown] ?? images[0];
  if (!image) {
    return <div className="aspect-square rounded-lg bg-neutral-50" />;
  }
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-lg bg-neutral-50">
        <Image
          key={image.url}
          src={image.url}
          alt={image.alt || name}
          fill
          priority
          sizes="(min-width: 768px) 560px, 100vw"
          className="object-contain"
        />
      </div>
      {images.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
          {images.map((item, index) => (
            <li key={item.url}>
              <button
                type="button"
                onClick={() => setShown(index)}
                aria-label={showLabel.replace('{n}', String(index + 1))}
                aria-pressed={index === shown}
                className={`relative block aspect-square w-full overflow-hidden rounded-md border bg-neutral-50 ${index === shown ? 'border-neutral-900' : 'border-neutral-200 hover:border-neutral-400'}`}
              >
                <Image
                  src={item.thumbnailUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="96px"
                  className="object-contain"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
