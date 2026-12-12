import {
  WORDPRESS_PREVIEW_LIST_MAX,
  type WordPressPreview,
  type WordPressPreviewCategory,
  type WordPressPreviewList,
  type WordPressPreviewOurProduct,
  type WordPressPreviewWooProduct,
} from '@ecomshop/shared';
import type { WooCategory, WooProduct } from './woocommerce.client.js';

/** A category of the shop here, as stored. */
export type OurCategory = {
  id: string;
  parentId: string | null;
  position: number;
  name: string;
};

export type WordPressTakeoverInput = {
  products: WordPressPreviewOurProduct[];
  categories: OurCategory[];
  wooProducts: WooProduct[];
  wooCategories: WooCategory[];
};

/** Up to this many examples are named in a warning. */
const EXAMPLES = 3;

/** SKUs and names: numbers by value, Ä with A (like natural_de here). */
export const BY_TEXT = new Intl.Collator('de-CH', { numeric: true });

/** A name as matched: spaces collapsed, case ignored. */
export const nameKey = (name: string) =>
  name.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('de-CH');

/** A path as matched. */
export const pathKey = (path: string[]) => path.map(nameKey).join('\u0000');

export const listed = <T>(items: T[]): WordPressPreviewList<T> => ({
  total: items.length,
  items: items.slice(0, WORDPRESS_PREVIEW_LIST_MAX),
});

const examples = (names: string[]) =>
  names
    .slice(0, EXAMPLES)
    .map((name) => `“${name}”`)
    .join(', ') + (names.length > EXAMPLES ? ', …' : '');

/**
 * How a shop's products and categories would take over its WooCommerce
 * ones: products matched by SKU (case ignored; WooCommerce's lowest id
 * first when several share one), categories by their names from the top
 * (case and spacing ignored). What WooCommerce has that we don't is left
 * alone. Reads nothing and changes nothing: the caller brings both sides.
 */
export function planWordPressTakeover(
  input: WordPressTakeoverInput,
): Omit<WordPressPreview, 'fetchedAt'> {
  const warnings: string[] = [];
  return {
    products: planProducts(input, warnings),
    categories: planCategories(input, warnings),
    warnings,
  };
}

function planProducts(
  input: WordPressTakeoverInput,
  warnings: string[],
): WordPressPreview['products'] {
  const wooBySku = new Map<string, WooProduct>();
  const shared: string[] = [];
  for (const woo of [...input.wooProducts].sort((a, b) => a.id - b.id)) {
    if (!woo.sku) continue;
    const key = woo.sku.toLowerCase();
    if (wooBySku.has(key)) shared.push(woo.sku);
    else wooBySku.set(key, woo);
  }

  const matched: WordPressPreview['products']['matched']['items'] = [];
  const toCreate: WordPressPreviewOurProduct[] = [];
  const used = new Set<number>();
  const ours = [...input.products].sort((a, b) =>
    BY_TEXT.compare(a.sku, b.sku),
  );
  for (const product of ours) {
    const woo = wooBySku.get(product.sku.toLowerCase());
    if (woo) {
      matched.push({ ours: product, woo: wooItem(woo) });
      used.add(woo.id);
    } else {
      toCreate.push(product);
    }
  }
  const unknown = input.wooProducts
    .filter((woo) => !used.has(woo.id))
    .sort(
      (a, b) =>
        // Those without a SKU last.
        Number(!a.sku) - Number(!b.sku) ||
        BY_TEXT.compare(a.sku, b.sku) ||
        BY_TEXT.compare(a.name, b.name) ||
        a.id - b.id,
    )
    .map(wooItem);

  if (shared.length) {
    warnings.push(
      `${shared.length} WooCommerce product${shared.length === 1 ? ' has' : 's have'} the SKU of another one there (case ignored): ${examples(shared)}. Only the first of each (the lowest id) is matched; the others are left alone.`,
    );
  }
  const notSimple = matched.filter(({ woo }) => woo.type !== 'simple');
  if (notSimple.length) {
    warnings.push(
      `${notSimple.length} product${notSimple.length === 1 ? '' : 's'} here match${notSimple.length === 1 ? 'es' : ''} a WooCommerce product that isn’t a simple one: ${examples(notSimple.map(({ woo }) => `${woo.sku} (${woo.type})`))}. Products here have no variations: check them before the takeover.`,
    );
  }
  const variable = input.wooProducts.filter((woo) => woo.type === 'variable');
  if (variable.length) {
    warnings.push(
      `WooCommerce has ${variable.length} variable product${variable.length === 1 ? '' : 's'}: their variations’ SKUs aren’t read, so a product here with one of them shows as new.`,
    );
  }
  return {
    matched: listed(matched),
    toCreate: listed(toCreate),
    unknown: listed(unknown),
  };
}

function wooItem(woo: WooProduct): WordPressPreviewWooProduct {
  return {
    id: woo.id,
    sku: woo.sku,
    name: woo.name,
    status: woo.status,
    type: woo.type,
  };
}

/**
 * Walks a tree depth first, siblings in `order`, giving each item its path
 * of names. Items whose parent is missing (or in a loop) go to the top.
 */
export function walk<T extends { name: string }, Id>(
  items: T[],
  id: (item: T) => Id,
  parent: (item: T) => Id | null,
  order: (a: T, b: T) => number,
): { orphans: T[]; paths: Array<{ item: T; path: string[] }> } {
  const ids = new Set(items.map(id));
  const children = new Map<Id | null, T[]>();
  const orphans: T[] = [];
  for (const item of items) {
    let up = parent(item);
    if (up !== null && !ids.has(up)) {
      orphans.push(item);
      up = null;
    }
    const siblings = children.get(up);
    if (siblings) siblings.push(item);
    else children.set(up, [item]);
  }
  const paths: Array<{ item: T; path: string[] }> = [];
  const seen = new Set<Id>();
  const visit = (up: Id | null, path: string[]) => {
    for (const item of [...(children.get(up) ?? [])].sort(order)) {
      if (seen.has(id(item))) continue;
      seen.add(id(item));
      const own = [...path, item.name];
      paths.push({ item, path: own });
      visit(id(item), own);
    }
  };
  visit(null, []);
  // Items in a loop are reached from nowhere: they go to the top.
  for (const item of items) {
    if (!seen.has(id(item))) {
      orphans.push(item);
      seen.add(id(item));
      paths.push({ item, path: [item.name] });
    }
  }
  return { orphans, paths };
}

function planCategories(
  input: WordPressTakeoverInput,
  warnings: string[],
): WordPressPreview['categories'] {
  const woo = walk(
    input.wooCategories,
    (category) => category.id,
    (category) => (category.parent === 0 ? null : category.parent),
    (a, b) => BY_TEXT.compare(a.name, b.name) || a.id - b.id,
  );
  if (woo.orphans.length) {
    warnings.push(
      `${woo.orphans.length} WooCommerce categor${woo.orphans.length === 1 ? 'y has' : 'ies have'} a parent WooCommerce didn’t send: ${examples(woo.orphans.map((category) => category.name))}. They’re matched as if at the top.`,
    );
  }
  const wooByPath = new Map<string, WooCategory>();
  const wooTwice: string[] = [];
  for (const { item, path } of woo.paths) {
    const key = pathKey(path);
    if (wooByPath.has(key)) wooTwice.push(path.join(' › '));
    else wooByPath.set(key, item);
  }
  if (wooTwice.length) {
    warnings.push(
      `${wooTwice.length} WooCommerce categor${wooTwice.length === 1 ? 'y has' : 'ies have'} the same names from the top as another one there: ${examples(wooTwice)}. Only the first is matched; the others are left alone.`,
    );
  }

  const ours = walk(
    input.categories,
    (category) => category.id,
    (category) => category.parentId,
    (a, b) => a.position - b.position || BY_TEXT.compare(a.name, b.name),
  );
  const matched: WordPressPreviewCategory[] = [];
  const toCreate: WordPressPreviewCategory[] = [];
  const used = new Set<number>();
  const ourPaths = new Set<string>();
  const oursTwice: string[] = [];
  for (const { item, path } of ours.paths) {
    const key = pathKey(path);
    if (ourPaths.has(key)) oursTwice.push(path.join(' › '));
    ourPaths.add(key);
    const match = wooByPath.get(key);
    if (match && !used.has(match.id)) {
      used.add(match.id);
      matched.push({ path, id: item.id, wooId: match.id });
    } else {
      toCreate.push({ path, id: item.id, wooId: null });
    }
  }
  if (oursTwice.length) {
    warnings.push(
      `${oursTwice.length} categor${oursTwice.length === 1 ? 'y' : 'ies'} here ha${oursTwice.length === 1 ? 's' : 've'} the same names from the top as another one here (case ignored): ${examples(oursTwice)}. WordPress doesn’t allow two categories of one name side by side: rename one before the takeover.`,
    );
  }
  const unknown = woo.paths
    .filter(({ item }) => !used.has(item.id))
    .map(({ item, path }) => ({ path, id: null, wooId: item.id }));
  return {
    matched: listed(matched),
    toCreate: listed(toCreate),
    unknown: listed(unknown),
  };
}
