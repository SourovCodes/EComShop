// A product's images (/products/:id/images). Every change saves at once,
// apart from the product form's Save.
import type { ProductImage } from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api, upload } from './api';
import { queryClient } from './query-client';

export const productImagesQuery = (productId: string) =>
  queryOptions({
    queryKey: ['products', 'images', productId],
    queryFn: () => api<ProductImage[]>(`${base(productId)}`),
  });

const base = (productId: string) =>
  `/products/${encodeURIComponent(productId)}/images`;

/** Adds an image at the end. */
export async function uploadProductImage(
  productId: string,
  file: File,
  onProgress?: (sent: number) => void,
  signal?: AbortSignal,
): Promise<ProductImage> {
  const image = await upload<ProductImage>(
    base(productId),
    file,
    onProgress,
    signal,
  );
  changed(productId, (images) => [
    ...images.filter((i) => i.id !== image.id),
    image,
  ]);
  return image;
}

/**
 * `ids`: every image of the product, in the new order. Shown at once; if
 * the server refuses, the images are read again from it (not put back from
 * a copy, which could miss an image added meanwhile).
 */
export async function reorderProductImages(productId: string, ids: string[]) {
  const mainBefore = images(productId)[0]?.id;
  set(productId, (list) =>
    ids.flatMap((id) => list.find((image) => image.id === id) ?? []),
  );
  try {
    const saved = await api<ProductImage[]>(base(productId), {
      method: 'PUT',
      body: { ids },
    });
    // Compared with the order before the drag, not the one shown during it.
    changed(productId, () => saved, mainBefore);
  } catch (error) {
    await queryClient
      .refetchQueries({
        queryKey: productImagesQuery(productId).queryKey,
        exact: true,
      })
      .catch(() => undefined);
    throw error;
  }
}

export async function setProductImageAlt(
  productId: string,
  imageId: string,
  alt: string,
) {
  const image = await api<ProductImage>(
    `${base(productId)}/${encodeURIComponent(imageId)}`,
    { method: 'PATCH', body: { alt } },
  );
  changed(productId, (list) =>
    list.map((i) => (i.id === image.id ? image : i)),
  );
}

export async function removeProductImage(productId: string, imageId: string) {
  await api<void>(`${base(productId)}/${encodeURIComponent(imageId)}`, {
    method: 'DELETE',
  });
  changed(productId, (list) => list.filter((i) => i.id !== imageId));
}

function images(productId: string): ProductImage[] {
  return queryClient.getQueryData(productImagesQuery(productId).queryKey) ?? [];
}

function set(
  productId: string,
  update: (images: ProductImage[]) => ProductImage[],
) {
  queryClient.setQueryData(productImagesQuery(productId).queryKey, (list) =>
    update(list ?? []),
  );
}

/**
 * Stores the new images; when the main one changed, the products lists
 * (which show its thumbnail) are refetched too, in the background: the
 * images card doesn't wait for them.
 */
function changed(
  productId: string,
  update: (images: ProductImage[]) => ProductImage[],
  mainBefore = images(productId)[0]?.id,
) {
  set(productId, update);
  if (images(productId)[0]?.id !== mainBefore) {
    void queryClient.invalidateQueries({
      queryKey: ['products', 'list'],
      refetchType: 'all',
    });
  }
}
