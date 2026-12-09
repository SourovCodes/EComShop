import { BadRequestException } from '@nestjs/common';
import { parseArchived } from './archived-query.js';
import { pgConstraint, pgErrorCode } from './db-errors.js';

describe('pgErrorCode', () => {
  it('reads the code on the error or on a wrapped cause', () => {
    expect(pgErrorCode({ code: '23505' })).toBe('23505');
    const wrapped = new Error('Failed query', {
      cause: Object.assign(new Error('duplicate key'), { code: '23505' }),
    });
    expect(pgErrorCode(wrapped)).toBe('23505');
  });

  it('is undefined for errors without a code', () => {
    expect(pgErrorCode(new Error('boom'))).toBeUndefined();
    expect(pgErrorCode(undefined)).toBeUndefined();
  });
});

describe('pgConstraint', () => {
  it('reads the constraint name on the error or a wrapped cause', () => {
    const wrapped = new Error('Failed query', {
      cause: Object.assign(new Error('duplicate key'), {
        code: '23505',
        constraint: 'products_sku_key',
      }),
    });
    expect(pgConstraint(wrapped)).toBe('products_sku_key');
    expect(pgConstraint(new Error('boom'))).toBeUndefined();
  });
});

describe('parseArchived', () => {
  it('defaults to active rows', () => {
    expect(parseArchived(undefined)).toBe(false);
    expect(parseArchived('false')).toBe(false);
    expect(parseArchived('true')).toBe(true);
  });

  it('refuses anything else', () => {
    expect(() => parseArchived('yes')).toThrow(BadRequestException);
  });
});
