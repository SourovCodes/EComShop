import { z } from 'zod';

/**
 * A shop's WordPress (WooCommerce) site, which our API will send products
 * and categories to until our own storefront replaces it.
 */

/**
 * The site's address as stored: http or https, no user, query or hash, no trailing
 * slash ("https://shop.example.ch", or "https://example.ch/shop" when
 * WordPress lives in a folder). A pasted dashboard or API address
 * (…/wp-admin/…, …/wp-json/…, …/wp-login.php) is cut back to the site's.
 * Null for anything else.
 */
export function normalizeWordPressUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    // "shop.example.ch" alone is taken as https.
    url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`,
    );
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (!url.hostname.includes('.')) return null;
  const path = url.pathname
    .replace(/\/(wp-admin|wp-json|wp-login\.php)(\/.*)?$/i, '')
    .replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

/** WooCommerce keys: "ck_" or "cs_" and 40 hex digits. */
const keyPattern = (prefix: 'ck' | 'cs') =>
  new RegExp(`^${prefix}_[0-9a-f]{40}$`);

/**
 * Saving a connection. An empty key or secret keeps the saved one (they're
 * never sent back to the admin); a new connection needs both.
 */
export const wordpressConnectionInputSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Enter the shop’s address')
    .max(500, 'At most 500 characters')
    .refine(
      (value) => normalizeWordPressUrl(value) !== null,
      'An http or https address, like https://shop.example.ch',
    )
    .transform((value) => normalizeWordPressUrl(value) ?? value),
  consumerKey: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || keyPattern('ck').test(value),
      'A WooCommerce consumer key starts with ck_ and has 40 more characters',
    ),
  consumerSecret: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || keyPattern('cs').test(value),
      'A WooCommerce consumer secret starts with cs_ and has 40 more characters',
    ),
});
export type WordPressConnectionInput = z.input<
  typeof wordpressConnectionInputSchema
>;
export type WordPressConnectionInputData = z.output<
  typeof wordpressConnectionInputSchema
>;

/**
 * Whether the API may write to the site: `test-site` for a `.local`
 * address (always), `live` on the live API (`WORDPRESS_WRITES=on`), else
 * `off`.
 */
export type WordPressWriteAccess = 'test-site' | 'live' | 'off';

/** A saved connection, without its secrets. */
export type WordPressConnection = {
  url: string;
  /** Whether changes may be sent to it from this API. */
  writeAccess: WordPressWriteAccess;
  /** The key's last characters ("ck_…1a2b"), to tell keys apart. */
  consumerKeyHint: string;
  updatedAt: string;
};

/** `GET /shops/:shopId/wordpress`: null while the shop has none. */
export type WordPressConnectionAnswer = {
  connection: WordPressConnection | null;
};

/** What testing a connection read from the site (it changes nothing). */
export type WordPressConnectionTest = {
  /** The site's name, as WordPress gives it. */
  siteName: string;
  /** How many products and product categories WooCommerce has. */
  products: number;
  categories: number;
};

/** How many items of each list a takeover preview sends (counts are whole). */
export const WORDPRESS_PREVIEW_LIST_MAX = 200;

/** A list in a preview: its whole count, and its first items. */
export type WordPressPreviewList<T> = { total: number; items: T[] };

/** A product here, as the preview shows it. */
export type WordPressPreviewOurProduct = {
  id: string;
  sku: string;
  /** Its title for the shop's type. */
  name: string;
  active: boolean;
};

/** A WooCommerce product, as the preview shows it. */
export type WordPressPreviewWooProduct = {
  id: number;
  /** Empty when it has none. */
  sku: string;
  name: string;
  /** publish, draft, pending, private… */
  status: string;
  /** simple, variable, grouped, external… */
  type: string;
};

/** A category here or in WooCommerce: its names from the top, down to it. */
export type WordPressPreviewCategory = {
  path: string[];
  /** Ours, when it is one of ours (else null). */
  id: string | null;
  /** WooCommerce's, when WooCommerce has it (else null). */
  wooId: number | null;
};

/**
 * `GET /shops/:shopId/wordpress/preview`: how this shop's products and
 * categories would take over its WooCommerce ones. Reading only: nothing
 * changes here or in WordPress.
 */
export type WordPressPreview = {
  products: {
    /** Matched by SKU (case ignored): they'd be updated from here. */
    matched: WordPressPreviewList<{
      ours: WordPressPreviewOurProduct;
      woo: WordPressPreviewWooProduct;
    }>;
    /** Ours with no WooCommerce product of their SKU: they'd be created. */
    toCreate: WordPressPreviewList<WordPressPreviewOurProduct>;
    /** WooCommerce's with no SKU of ours (or none at all): left alone. */
    unknown: WordPressPreviewList<WordPressPreviewWooProduct>;
  };
  categories: {
    /** Matched by their names from the top (case ignored). */
    matched: WordPressPreviewList<WordPressPreviewCategory>;
    toCreate: WordPressPreviewList<WordPressPreviewCategory>;
    unknown: WordPressPreviewList<WordPressPreviewCategory>;
  };
  warnings: string[];
  fetchedAt: string;
};

/** What sending would do with one category. */
export type WordPressCategoryAction =
  /** Not in WooCommerce yet: created there. */
  | 'create'
  /** In WooCommerce with something to change (name, place or order). */
  | 'update'
  /** Found in WooCommerce by its names, unchanged: only linked. */
  | 'link'
  /** Sent before, nothing to change. */
  | 'unchanged'
  /** Inactive here (or under an inactive one): not sent. */
  | 'skip'
  /** Deleted or made inactive here after it was sent: deleted there. */
  | 'delete';

/** A category in a send preview (ours, or one to delete in WooCommerce). */
export type WordPressCategorySendItem = {
  /** Ours (null for one deleted here). */
  id: string | null;
  /** WooCommerce's, when it has it. */
  wooId: number | null;
  /** Its names from the top: ours, or WooCommerce's for a deletion. */
  path: string[];
  action: WordPressCategoryAction;
  /** For `update`: what changes. */
  changes: {
    /** WooCommerce's name now, when it is renamed. */
    renamedFrom: string | null;
    moved: boolean;
    reordered: boolean;
    /** Its picture here is sent (new, or changed since sent). */
    picture: boolean;
  } | null;
};

/** `GET /shops/:shopId/wordpress/categories/send`. Reads only. */
export type WordPressCategorySendPreview = {
  /** Ours in tree order, then the deletions. */
  items: WordPressCategorySendItem[];
  counts: Record<WordPressCategoryAction, number> & {
    /** WooCommerce's categories we never sent: left alone. */
    leftAlone: number;
  };
  leftAlone: WordPressPreviewList<WordPressPreviewCategory>;
  /** Problems that stop a send until they're fixed here. */
  blockers: string[];
  warnings: string[];
  /** Links to categories since deleted in WooCommerce: a send forgets them. */
  forgotten: number;
  writeAccess: WordPressWriteAccess;
  /** Sending goes ahead only when its own plan still has this. */
  fingerprint: string;
};

export const wordpressCategorySendInputSchema = z.object({
  fingerprint: z.string().min(1).max(200),
});
export type WordPressCategorySendInput = z.output<
  typeof wordpressCategorySendInputSchema
>;

/** What a send did. */
export type WordPressCategorySendResult = {
  created: number;
  updated: number;
  linked: number;
  deleted: number;
  /** Categories WooCommerce refused, with its reason. */
  problems: Array<{ path: string[]; message: string }>;
  /**
   * Set when the send stopped before the end (time up, or WooCommerce
   * failed): what's done is kept; sending again does the rest.
   */
  stopped: string | null;
};

/** Sending products: every one, or only those changed since last sent. */
export const WORDPRESS_PRODUCT_SEND_KINDS = ['changes', 'full'] as const;
export type WordPressProductSendKind =
  (typeof WORDPRESS_PRODUCT_SEND_KINDS)[number];
export const wordpressProductSendInputSchema = z.object({
  kind: z.enum(WORDPRESS_PRODUCT_SEND_KINDS),
});
export type WordPressProductSendInput = z.infer<
  typeof wordpressProductSendInputSchema
>;

/** The most problems a run keeps (the count goes on). */
export const WORDPRESS_PRODUCT_PROBLEMS_MAX = 500;

export type WordPressProductRunCounts = {
  /** New in WooCommerce. */
  created: number;
  /** Changed there, found by SKU the first time. */
  updated: number;
  /** Taken back out of WooCommerce's trash. */
  restored: number;
  /** Already as sent (a changes run skips them). */
  unchanged: number;
  /** Refused by WooCommerce, or left out (see problems). */
  failed: number;
};

/** A run sending a shop's products to its WordPress site. */
export type WordPressProductRun = {
  id: string;
  kind: WordPressProductSendKind;
  status: 'running' | 'done' | 'failed' | 'stopped' | 'interrupted';
  phase: 'reading' | 'products';
  done: number;
  total: number;
  counts: Partial<WordPressProductRunCounts>;
  problems: string[];
  /** All of them, also past the ones kept. */
  problemCount: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};
