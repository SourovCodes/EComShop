import { z } from 'zod';
import { rappenSchema } from './money.js';
import { PAYMENT_METHODS, SHOP_TYPES } from './constants.js';

export const shopTypeSchema = z.enum(SHOP_TYPES);
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

const DOMAIN_HINT = 'Enter a domain like shop.example.ch';

/**
 * Normalises a domain the way browsers send it in the Host header:
 * lower case, no trailing dot, and umlauts in punycode
 * ("münchen.ch" → "xn--mnchen-3ya.ch").
 */
export function normalizeDomain(value: string): string {
  let domain = value.trim().toLowerCase().replace(/\.$/, '');
  // Only convert bare non-ASCII names: URL would silently drop a path,
  // port or credentials, which must fail validation instead.
  if (
    [...domain].some((char) => char.charCodeAt(0) > 127) &&
    !/[/:?#@\s\\]/.test(domain)
  ) {
    try {
      domain = new URL(`http://${domain}`).hostname;
    } catch {
      // Leave it as is; the hostname check below rejects it.
    }
  }
  return domain;
}

/** A public storefront domain, e.g. "shop.example.ch". */
export const domainSchema = z
  .string()
  .transform(normalizeDomain)
  .pipe(z.hostname(DOMAIN_HINT))
  .refine((domain) => domain.includes('.'), DOMAIN_HINT)
  .refine(
    (domain) => !/^[\d.]+$/.test(domain),
    'Use a domain name, not an IP address',
  );

export const SHOP_KEY_MAX = 50;

/**
 * A shop's short name, e.g. "3ag-education": lower-case letters and digits
 * in groups joined by single dashes. The shop's storefront app has it
 * written in its code and asks the API for its shop by it.
 */
export const shopKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(SHOP_KEY_MAX)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lower-case letters, digits and single dashes, e.g. 3ag-education',
  );

/** What an admin fills in to create or edit a shop. */
export const shopInputSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  type: shopTypeSchema,
  /**
   * The storefront domain (no https://, no path), as normalizeDomain stores
   * it; null (or empty) while the shop has none.
   */
  domain: z
    .string()
    .nullable()
    .transform((value) => (value?.trim() ? value : null))
    .pipe(domainSchema.nullable()),
  /**
   * The shop's id in Kontor (the CRM), to sync its categories from; any
   * text Kontor uses. Null (or empty) while it isn't linked. Several shops
   * may share one.
   */
  kontorShopId: z
    .string()
    .nullable()
    .transform((value) => value?.trim() || null)
    .pipe(z.string().max(100, 'At most 100 characters').nullable()),
  /**
   * Its short name (shopKeySchema), unique; null (or empty) while it has
   * none: a shop without one has no storefront app yet. No default, so a
   * client that leaves it out (an older admin) is refused instead of
   * taking the shop's storefront away.
   */
  key: z
    .string()
    .nullable()
    .transform((value) => value?.trim() || null)
    .pipe(shopKeySchema.nullable()),
  paymentMethods: z
    .array(paymentMethodSchema)
    .min(1, 'Pick at least one payment method')
    .refine(isUnique, 'Each payment method only once'),
  /**
   * Where the shop gets its notices (a new organization, later orders),
   * and the Reply-To of what it sends customers; null (or empty) for none.
   */
  email: z
    .string()
    .nullable()
    .transform((value) => value?.trim().toLowerCase() || null)
    .pipe(z.email('Enter an email address').max(254).nullable()),
  /**
   * What sending one order costs, in rappen, with or without VAT as the
   * shop's prices are (PRICES_INCLUDE_VAT); null: shipping isn't charged.
   */
  shippingFee: rappenSchema.nullable(),
  /**
   * Orders whose products come to at least this much (rappen) are sent
   * free; null: never free.
   */
  freeShippingFrom: rappenSchema.nullable(),
});
export type ShopInput = z.input<typeof shopInputSchema>;
/** A shop input after validation (defaults filled in, domain normalised). */
export type ShopInputData = z.output<typeof shopInputSchema>;

/** A shop as stored and returned by the API. */
export const shopSchema = shopInputSchema.extend({
  id: z.string().min(1),
});
export type Shop = z.infer<typeof shopSchema>;

/**
 * What sending an order costs in this shop, given what its products come
 * to (both in rappen): 0 when shipping isn't charged or the order is large
 * enough.
 */
export function shippingCost(
  shop: Pick<Shop, 'shippingFee' | 'freeShippingFrom'>,
  subtotal: number,
): number {
  if (shop.shippingFee === null) return 0;
  if (shop.freeShippingFrom !== null && subtotal >= shop.freeShippingFrom) {
    return 0;
  }
  return shop.shippingFee;
}

function isUnique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}
