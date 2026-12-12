import {
  eduSettingsSchema,
  SHOPS,
  type EduSettings,
  type ShopKey,
  type StorefrontShop,
} from '@ecomshop/shared';

/** The shop this app is the storefront of (its key in SHOPS, shared). */
export const SHOP_KEY = '3ag-education' satisfies ShopKey;

/**
 * The shop's own settings, as saved in the admin; the ones in code when
 * what is stored isn't what the schema allows (an older version's).
 */
export function shopSettings(shop: StorefrontShop): EduSettings {
  const parsed = eduSettingsSchema.safeParse(shop.settings);
  return parsed.success ? parsed.data : SHOPS[SHOP_KEY].defaults;
}
