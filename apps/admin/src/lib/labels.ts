import type { PaymentMethod, ShopType } from '@ecomshop/shared/constants';

export const SHOP_TYPE_LABELS: Record<ShopType, string> = {
  b2c: 'B2C',
  b2b: 'B2B',
  edu: 'Edu',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: 'Card',
  twint: 'TWINT',
  invoice: 'Invoice',
};

/**
 * Header and footer designs the storefront offers. Only "default" exists
 * until the storefront builds more; this list then moves to shared.
 */
export const LAYOUT_VARIANTS = [{ value: 'default', label: 'Default' }];
