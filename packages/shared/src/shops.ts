import { z } from 'zod';
import type { ShopType } from './constants.js';

// The shops are written here, in code: each has its own storefront app
// (apps/shop-<key>) and may have settings no other shop has. The database
// keeps one row per shop for what is edited in the admin (domain, Kontor
// shop, payment methods, these settings); the API adds a missing row when
// it starts. A new shop: add it here, build its storefront app, and give
// the admin a form for its settings (apps/admin, shops/settings).

const line = (max: number) => z.string().trim().max(max);

/** 3ag Education: what its header, banner and footer show. */
export const eduSettingsSchema = z.object({
  phone: line(50),
  /** When the phone is answered, e.g. "Mo. - Fr. 9-15 Uhr". */
  phoneHours: line(100),
  email: z.union([z.literal(''), z.email('Enter an email address')]),
  address: line(200),
  /** Short lines shown in turn in the banner under the menu; none hides it. */
  announcements: z
    .array(line(120).min(1))
    .max(5, 'At most 5 announcements')
    .default([]),
});
export type EduSettings = z.output<typeof eduSettingsSchema>;

export type ShopDefinition<Settings = Record<string, unknown>> = {
  name: string;
  type: ShopType;
  /** Checks the shop's own settings (the `settings` of its row). */
  settings: z.ZodType<Settings>;
  /** Its settings when its row is first made. */
  defaults: Settings;
};

export const SHOPS = {
  '3ag-education': {
    name: '3ag Education',
    type: 'edu',
    settings: eduSettingsSchema,
    defaults: {
      phone: '061 683 47 57',
      phoneHours: 'Mo. - Fr. 9-15 Uhr',
      email: 'shop@3ag.education',
      address: 'Tramstrasse 66, 4142 Münchenstein',
      announcements: [],
    },
  } satisfies ShopDefinition<EduSettings>,
} as const;

export type ShopKey = keyof typeof SHOPS;
export const SHOP_KEYS = Object.keys(SHOPS) as ShopKey[];

export function isShopKey(key: string): key is ShopKey {
  return Object.hasOwn(SHOPS, key);
}

/** A shop without settings of its own takes none. */
const noSettings = z.object({}).strict();

/** What checks a shop's own settings; nothing is allowed for an unknown key. */
export function shopSettingsSchema(
  key: string,
): z.ZodType<Record<string, unknown>, Record<string, unknown>> {
  return isShopKey(key) ? SHOPS[key].settings : noSettings;
}
