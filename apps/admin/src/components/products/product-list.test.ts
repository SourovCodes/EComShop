import { describe, expect, it } from 'vitest';
import { listQueryString, listTitle, parseListSearch } from './product-list';

describe('parseListSearch', () => {
  it('keeps a manufacturer id (lower case) or "none", and drops others', () => {
    const id = '0B6F3C1E-5A2D-4E8B-9C41-6D2F7A8E1B01';
    expect(parseListSearch({ manufacturer: id })).toEqual({
      manufacturer: id.toLowerCase(),
    });
    expect(parseListSearch({ manufacturer: 'none' })).toEqual({
      manufacturer: 'none',
    });
    expect(parseListSearch({ manufacturer: 'acme' })).toEqual({});
    // Not a UUID the API takes (version and variant bits).
    expect(
      parseListSearch({
        manufacturer: '00000000-0000-0000-0000-000000000001',
      }),
    ).toEqual({});
  });

  it('keeps known values and drops defaults and junk', () => {
    expect(
      parseListSearch({
        q: 'pen',
        status: 'inactive',
        issue: 'no-price',
        sort: 'b2b',
        dir: 'desc',
        page: 3,
      }),
    ).toEqual({
      q: 'pen',
      status: 'inactive',
      issue: 'no-price',
      sort: 'b2b',
      dir: 'desc',
    });
    expect(
      parseListSearch({
        q: '',
        status: 'all',
        issue: 'nope',
        sort: 'name',
        dir: 'up',
      }),
    ).toEqual({});
    // Spaces stay while typing; the API ignores them.
    expect(parseListSearch({ q: ' ab' })).toEqual({ q: ' ab' });
  });
});

describe('listQueryString', () => {
  it('sends the manufacturer filter', () => {
    expect(listQueryString({ manufacturer: 'none' }, 0)).toBe(
      'manufacturer=none',
    );
  });

  it('sends only what is set, with the text trimmed', () => {
    expect(listQueryString({}, 0)).toBe('');
    expect(listQueryString({ q: '  ' }, 0)).toBe('');
    expect(
      listQueryString(
        {
          q: ' abel ',
          status: 'active',
          issue: 'low-stock',
          sort: 'edu',
          dir: 'desc',
        },
        100,
      ),
    ).toBe('q=abel&status=active&issue=low-stock&sort=edu&dir=desc&offset=100');
  });
});

describe('listTitle', () => {
  it('shows B2C, else the first filled version', () => {
    expect(listTitle({ name: { b2c: 'Pen', b2b: 'Box', edu: '' } })).toBe(
      'Pen',
    );
    expect(listTitle({ name: { b2c: '', b2b: '', edu: 'Abacus' } })).toBe(
      'Abacus',
    );
  });
});
