import { describe, expect, it } from 'vitest';
import { SHOP_TYPES } from './constants.js';
import { isShopKey, SHOP_KEYS, SHOPS, shopSettingsSchema } from './shops.js';

describe('SHOPS', () => {
  it.each(SHOP_KEYS)('%s has a name, a type and valid defaults', (key) => {
    const shop = SHOPS[key];
    expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(shop.name.trim()).not.toBe('');
    expect(SHOP_TYPES).toContain(shop.type);
    expect(shop.settings.parse(shop.defaults)).toEqual(shop.defaults);
  });

  it('knows its keys', () => {
    expect(isShopKey('3ag-education')).toBe(true);
    expect(isShopKey('toString')).toBe(false);
  });
});

describe('shopSettingsSchema', () => {
  it('checks a shop’s own settings', () => {
    const schema = shopSettingsSchema('3ag-education');
    const settings = { ...SHOPS['3ag-education'].defaults };
    expect(
      schema.parse({ ...settings, announcements: [' Neu im Shop '] }),
    ).toMatchObject({ announcements: ['Neu im Shop'] });
    expect(schema.safeParse({ ...settings, email: 'nobody' }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ ...settings, announcements: Array(6).fill('x') })
        .success,
    ).toBe(false);
  });

  it('allows no settings for a shop that isn’t in code', () => {
    const schema = shopSettingsSchema('somewhere-else');
    expect(schema.parse({})).toEqual({});
    expect(schema.safeParse({ phone: '1' }).success).toBe(false);
  });
});
