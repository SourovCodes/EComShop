import { z } from 'zod';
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

/**
 * What is edited of a shop in the admin. Which shops exist, and each one's
 * name and type, are written in code (SHOPS in shops.ts).
 */
export const shopInputSchema = z.object({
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
  paymentMethods: z
    .array(paymentMethodSchema)
    .min(1, 'Pick at least one payment method')
    .refine(isUnique, 'Each payment method only once'),
  /**
   * The settings only this shop has. Checked against the shop's own schema
   * (shopSettingsSchema(key)) by the API when saved; left out, the stored
   * ones stay.
   */
  settings: z.record(z.string(), z.unknown()).optional(),
});
export type ShopInput = z.input<typeof shopInputSchema>;
/** A shop input after validation (defaults filled in, domain normalised). */
export type ShopInputData = z.output<typeof shopInputSchema>;

/** A shop as stored and returned by the API. */
export const shopSchema = shopInputSchema.extend({
  id: z.string().min(1),
  /** Names the shop in code (SHOPS); never changes. */
  key: z.string().min(1),
  name: z.string().min(1),
  type: shopTypeSchema,
  settings: z.record(z.string(), z.unknown()),
});
export type Shop = z.infer<typeof shopSchema>;

function isUnique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}
