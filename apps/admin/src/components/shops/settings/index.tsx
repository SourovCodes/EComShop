import type { ComponentType } from 'react';
import type { ShopKey } from '@ecomshop/shared';
import { EduSettingsFields } from './3ag-education';

/** What a shop's own settings fields get from the shop form. */
export type ShopSettingsProps = {
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
  onBlur: () => void;
  /** Show what is wrong: the person left a field or tried to save. */
  showErrors: boolean;
};

/**
 * The fields for the settings only one shop has, by the shop's key in
 * code (SHOPS in shared). A shop without an entry has no such settings.
 * Each form edits what that shop's schema in shared allows.
 */
export const SHOP_SETTINGS_FIELDS: Partial<
  Record<ShopKey, ComponentType<ShopSettingsProps>>
> = {
  '3ag-education': EduSettingsFields,
};

export function shopSettingsFields(
  key: string,
): ComponentType<ShopSettingsProps> | undefined {
  return Object.hasOwn(SHOP_SETTINGS_FIELDS, key)
    ? SHOP_SETTINGS_FIELDS[key as ShopKey]
    : undefined;
}
