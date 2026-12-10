import { describe, expect, it } from 'vitest';
import { parseShopListSearch, shopListQueryString } from './shop-list';

describe('parseShopListSearch', () => {
  it('keeps known values and drops defaults and junk', () => {
    expect(parseShopListSearch({ q: 'zürich', type: 'edu', page: 2 })).toEqual({
      q: 'zürich',
      type: 'edu',
    });
    expect(parseShopListSearch({ q: '', type: 'all' })).toEqual({});
    expect(parseShopListSearch({ type: 'b2x' })).toEqual({});
    expect(parseShopListSearch({ q: ' ab' })).toEqual({ q: ' ab' });
  });
});

describe('shopListQueryString', () => {
  it('sends only what is set, with the text trimmed', () => {
    expect(shopListQueryString({}, 0)).toBe('');
    expect(shopListQueryString({ q: '  ' }, 0)).toBe('');
    expect(shopListQueryString({ q: ' a&b ', type: 'b2b' }, 50)).toBe(
      'q=a%26b&type=b2b&offset=50',
    );
  });
});
