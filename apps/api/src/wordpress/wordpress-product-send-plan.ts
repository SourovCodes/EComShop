import { createHash } from 'node:crypto';
import type { ShopType, WordPressProductSendKind } from '@ecomshop/shared';
import type {
  WooImageWrite,
  WooProduct,
  WooProductWrite,
} from './woocommerce.client.js';

/** One of our products, as the shop's WordPress site gets it. */
export type SendProduct = {
  id: string;
  sku: string;
  /** The shop type's title and descriptions, versions already resolved. */
  name: string;
  shortDescription: string;
  longDescription: string;
  /** The shop type's price in rappen; null: not set. */
  price: number | null;
  stock: number;
  /** Active here, and (for a Kontor product) still in Kontor. */
  active: boolean;
  /** This shop's categories it is in. */
  categoryIds: string[];
  /** In their order; `url` is the full picture's public address. */
  images: Array<{ id: string; url: string; alt: string }>;
};

export type ProductLink = {
  productId: string;
  wooId: number;
  sentHash: string;
};

export type ProductSendInput = {
  kind: WordPressProductSendKind;
  products: SendProduct[];
  /** WooCommerce's products, trashed ones apart. */
  wooProducts: WooProduct[];
  trashed: WooProduct[];
  links: ProductLink[];
  /** Our sent, shown categories' WooCommerce ids. */
  categoryWoo: ReadonlyMap<string, number>;
  /** Our images already in the site's media. */
  imageMedia: ReadonlyMap<string, number>;
};

export type PlannedProduct = {
  productId: string;
  sku: string;
  action: 'create' | 'update' | 'restore';
  /** null for a create. */
  wooId: number | null;
  write: WooProductWrite;
  hash: string;
  /** The images sent, in order (none: WooCommerce keeps its own). */
  imageIds: string[];
};

export type ProductSendPlan = {
  items: PlannedProduct[];
  /** Already as last sent (a changes run only). */
  unchanged: number;
  /** Left out, with why (e.g. a variable product in WooCommerce). */
  problems: string[];
  /** Links to WooCommerce products deleted for good: forgotten. */
  staleLinks: number[];
};

/**
 * Why the site's "Prices entered with tax" setting doesn't fit the shop's
 * prices (B2C's include VAT, B2B's and Edu's don't), or null when it fits
 * (or couldn't be read). Prices are sent as they are.
 */
export function taxSettingMismatch(
  type: ShopType,
  pricesIncludeTax: boolean | null,
): string | null {
  const wanted = type === 'b2c';
  if (pricesIncludeTax === null || pricesIncludeTax === wanted) return null;
  return wanted
    ? 'The WordPress site’s prices are entered without tax, but this B2C shop’s prices include VAT: set WooCommerce → Settings → Tax → “Prices entered with tax” to Yes.'
    : 'The WordPress site’s prices are entered with tax, but this shop’s prices exclude VAT: set WooCommerce → Settings → Tax → “Prices entered with tax” to No.';
}

/** Rappen as WooCommerce's price text; empty: no price. */
export const wooPrice = (rappen: number | null) =>
  rappen === null ? '' : (rappen / 100).toFixed(2);

/**
 * What sending the shop's products to its WooCommerce site does. A
 * product sent before goes to the same WooCommerce product (taken out of
 * the trash if it's there); one never sent takes the WooCommerce product
 * with its SKU (case ignored; the lowest id when several share it), else
 * a trashed one with it (restored, its old address name too), else a new one. WooCommerce's
 * products we never sent are left alone. Only simple products are taken
 * over: another type is a problem, left as it is. Inactive products
 * become private. Prices go as they are. Our images replace WooCommerce's;
 * with none here, WooCommerce keeps its own. A "changes" run skips the
 * products whose sent fields haven't changed since last sent.
 */
export function planWordPressProductSend(
  input: ProductSendInput,
): ProductSendPlan {
  const live = new Map(input.wooProducts.map((p) => [p.id, p]));
  const trash = new Map(input.trashed.map((p) => [p.id, p]));
  const staleLinks: number[] = [];
  const linkOf = new Map<string, ProductLink>();
  const taken = new Set<number>();
  for (const link of input.links) {
    if (!live.has(link.wooId) && !trash.has(link.wooId)) {
      staleLinks.push(link.wooId);
      continue;
    }
    linkOf.set(link.productId, link);
    taken.add(link.wooId);
  }
  // Unlinked WooCommerce products by SKU, the lowest id first.
  const bySku = (list: WooProduct[]) => {
    const map = new Map<string, WooProduct>();
    for (const p of [...list].sort((a, b) => a.id - b.id)) {
      const key = p.sku.toLowerCase();
      if (key && !taken.has(p.id) && !map.has(key)) map.set(key, p);
    }
    return map;
  };
  const liveBySku = bySku(input.wooProducts);
  const trashBySku = bySku(input.trashed);

  const items: PlannedProduct[] = [];
  const problems: string[] = [];
  let unchanged = 0;
  for (const product of input.products) {
    const link = linkOf.get(product.id);
    const key = product.sku.toLowerCase();
    let target: WooProduct | undefined;
    let action: PlannedProduct['action'];
    if (link) {
      target = live.get(link.wooId) ?? trash.get(link.wooId);
      action = live.has(link.wooId) ? 'update' : 'restore';
    } else if ((target = liveBySku.get(key))) {
      action = 'update';
    } else if ((target = trashBySku.get(key))) {
      action = 'restore';
    } else {
      action = 'create';
    }
    if (target) {
      // Taken once: another product here with this SKU can't have it too.
      liveBySku.delete(key);
      trashBySku.delete(key);
      if (target.type !== 'simple') {
        problems.push(
          `${product.sku}: WooCommerce’s product #${target.id} is a ${target.type || 'unknown'} product; only simple ones are taken over, so it’s left as it is`,
        );
        continue;
      }
    }
    const { write, hash, imageIds } = productWrite(product, input);
    if (
      input.kind === 'changes' &&
      action === 'update' &&
      link?.sentHash === hash
    ) {
      unchanged++;
      continue;
    }
    items.push({
      productId: product.id,
      sku: product.sku,
      action,
      wooId: target?.id ?? null,
      write:
        action === 'create'
          ? { type: 'simple', ...write }
          : action === 'restore'
            ? { ...write, ...untrashedSlug(target?.slug ?? '') }
            : write,
      hash,
      imageIds,
    });
  }
  return { items, unchanged, problems, staleLinks };
}

/**
 * WordPress adds `__trashed` to a trashed product's address name, and only
 * its own Restore takes it off: restored by its status, the old address
 * is set again.
 */
function untrashedSlug(slug: string): { slug?: string } {
  const restored = slug.replace(/__trashed(-\d+)?$/, '');
  return restored && restored !== slug ? { slug: restored } : {};
}

/** The fields sent for a product, and a hash of what they say. */
function productWrite(product: SendProduct, input: ProductSendInput) {
  const categories = [
    ...new Set(
      product.categoryIds
        .map((id) => input.categoryWoo.get(id))
        .filter((id) => id !== undefined),
    ),
  ]
    .sort((a, b) => a - b)
    .map((id) => ({ id }));
  const write: WooProductWrite = {
    name: product.name,
    status: product.active ? 'publish' : 'private',
    sku: product.sku,
    regular_price: wooPrice(product.price),
    description: product.longDescription,
    short_description: product.shortDescription,
    manage_stock: true,
    stock_quantity: product.stock,
    categories,
  };
  const imageIds = product.images.map((image) => image.id);
  if (product.images.length) {
    write.images = product.images.map((image): WooImageWrite => {
      const media = input.imageMedia.get(image.id);
      return media === undefined
        ? { src: image.url, alt: image.alt }
        : { id: media, alt: image.alt };
    });
  }
  // The images as ours (id and alt), not as sent: uploading them once
  // doesn't make the product look changed.
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        ...write,
        images: product.images.map((image) => [image.id, image.alt]),
      }),
    )
    .digest('hex');
  return { write, hash, imageIds };
}
