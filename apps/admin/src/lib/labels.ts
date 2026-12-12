import type { PaymentMethod, ShopType } from '@ecomshop/shared/constants';

export const SHOP_TYPE_LABELS: Record<ShopType, string> = {
  b2c: 'B2C',
  b2b: 'B2B',
  edu: 'Edu',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  stripe: 'Stripe',
  invoice: 'Invoice',
};
