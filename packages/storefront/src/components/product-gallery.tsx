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
  if (!current) return <p>{noImage}</p>;
  return (
    <div>
      {/* oxlint-disable-next-line nextjs/no-img-element -- images come from the API's media host */}
      <img
        src={current.url}
        alt={current.alt || name}
        width={current.width}
        height={current.height}
      />
      {images.length > 1 && (
        <ul>
          {images.map((image, i) => (
            <li key={image.url}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`${i + 1} / ${images.length}`}
                aria-current={i === index}
              >
                {/* oxlint-disable-next-line nextjs/no-img-element -- thumbnails from the API's media host */}
                <img src={image.thumbnailUrl} alt="" width={64} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
