import type { KontorShopList } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import { findKontorShop, kontorShopChoices } from './kontor';

const toys = { id: '3ab38157-7269-427c-a9eb-905244c10aaf', name: 'ToysOnline' };
const tiger = { id: '732ffcc4-58c5-42c2-9c63-d1d2189c005c', name: 'Tigerbox' };
const list: KontorShopList = {
  shops: [tiger, toys],
  fetchedAt: '2026-12-11T10:00:00.000Z',
};

describe('findKontorShop', () => {
  it('finds a shop by ID, whatever the case', () => {
    expect(findKontorShop(list, toys.id)).toBe(toys);
    expect(findKontorShop(list, toys.id.toUpperCase())).toBe(toys);
  });

  it('finds nothing without an ID, a list or a match', () => {
    expect(findKontorShop(list, '')).toBeUndefined();
    expect(findKontorShop(list, null)).toBeUndefined();
    expect(findKontorShop(undefined, toys.id)).toBeUndefined();
    expect(findKontorShop(list, 'gone')).toBeUndefined();
  });
});

describe('kontorShopChoices', () => {
  it('offers Kontor’s shops with nothing chosen when not linked', () => {
    expect(kontorShopChoices(list, '')).toEqual({
      choices: [tiger, toys],
      selected: null,
      missing: false,
    });
  });

  it('chooses the linked shop', () => {
    expect(kontorShopChoices(list, toys.id.toUpperCase())).toEqual({
      choices: [tiger, toys],
      selected: toys,
      missing: false,
    });
  });

  it('keeps a saved ID Kontor doesn’t list, first and marked', () => {
    const saved = { id: 'gone', name: 'gone', missing: true };
    expect(kontorShopChoices(list, 'gone')).toEqual({
      choices: [saved, tiger, toys],
      selected: saved,
      missing: true,
    });
  });
});
