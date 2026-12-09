import { z } from 'zod';

export const SHOP_TYPES = ['b2c', 'b2b', 'edu'] as const;
export const shopTypeSchema = z.enum(SHOP_TYPES);
export type ShopType = z.infer<typeof shopTypeSchema>;

/**
 * Whether a shop type's prices include VAT. B2C shops show prices with VAT;
 * B2B and education shops show them without, and VAT is added at checkout.
 */
export const PRICES_INCLUDE_VAT: Record<ShopType, boolean> = {
  b2c: true,
  b2b: false,
  edu: false,
};

export const PAYMENT_METHODS = ['card', 'twint', 'invoice'] as const;
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** What an admin fills in to create or edit a shop. */
export const shopInputSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  type: shopTypeSchema,
  /** The storefront domain, e.g. "shop.example.ch" (no https://, no path). */
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.hostname('Enter a domain like shop.example.ch')),
  paymentMethods: z
    .array(paymentMethodSchema)
    .min(1, 'Pick at least one payment method')
    .refine(isUnique, 'Each payment method only once'),
  /** Which coded header/footer design the storefront uses for this shop. */
  headerVariant: z.string().trim().min(1).max(50).default('default'),
  footerVariant: z.string().trim().min(1).max(50).default('default'),
});
export type ShopInput = z.input<typeof shopInputSchema>;

/** A shop as stored and returned by the API. */
export const shopSchema = shopInputSchema.extend({
  id: z.string().min(1),
});
export type Shop = z.infer<typeof shopSchema>;

function isUnique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}
