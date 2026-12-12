import { z } from 'zod';

/**
 * A shop's WordPress (WooCommerce) site, which our API will send products
 * and categories to until our own storefront replaces it.
 */

/**
 * The site's address as stored: https, no user, query or hash, no trailing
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
  if (url.protocol !== 'https:') return null;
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
      'An https address, like https://shop.example.ch',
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

/** A saved connection, without its secrets. */
export type WordPressConnection = {
  url: string;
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
