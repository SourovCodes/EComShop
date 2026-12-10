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
): Promise<ProductImage> {
  const image = await upload<ProductImage>(base(productId), file, onProgress);
  await changed(productId, (images) => [
    ...images.filter((i) => i.id !== image.id),
    image,
  ]);
  return image;
}

/** `ids`: every image of the product, in the new order. */
export async function reorderProductImages(productId: string, ids: string[]) {
  const before = images(productId);
  // Shown in the new order at once; put back if the server refuses.
  set(productId, (list) =>
    ids.flatMap((id) => list.find((image) => image.id === id) ?? []),
  );
  try {
    const saved = await api<ProductImage[]>(base(productId), {
      method: 'PUT',
      body: { ids },
    });
    // Compared with the order before the drag, not the one shown during it.
    await changed(productId, () => saved, before[0]?.id);
  } catch (error) {
    set(productId, () => before);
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
  await changed(productId, (list) =>
    list.map((i) => (i.id === image.id ? image : i)),
  );
}

export async function removeProductImage(productId: string, imageId: string) {
  await api<void>(`${base(productId)}/${encodeURIComponent(imageId)}`, {
    method: 'DELETE',
  });
  await changed(productId, (list) => list.filter((i) => i.id !== imageId));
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
 * Stores the new images; when the main one changed, the products list
 * (which shows its thumbnail) is refetched too.
 */
async function changed(
  productId: string,
  update: (images: ProductImage[]) => ProductImage[],
  mainBefore = images(productId)[0]?.id,
) {
  set(productId, update);
  if (images(productId)[0]?.id !== mainBefore) {
    await queryClient.invalidateQueries({
      queryKey: ['products', 'list'],
      refetchType: 'all',
    });
  }
}
