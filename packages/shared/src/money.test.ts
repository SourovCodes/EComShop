import { describe, expect, it } from 'vitest';
import { parseChf, rappenSchema } from './money.js';

describe('parseChf', () => {
  it.each([
    ['12.90', 1290],
    ['12,90', 1290],
    ['12.9', 1290],
    ['12', 1200],
    ['0.05', 5],
    ['0.29', 29],
    ["1'200.50", 120050],
    ['1’200', 120000],
    ['CHF 8.50', 850],
    ['  7  ', 700],
  ])('reads %j as %d rappen', (text, rappen) => {
    expect(parseChf(text)).toBe(rappen);
  });

  it.each(['', 'abc', '12.999', '-5', '1.2.3', '12.', '.50'])(
    'rejects %j',
    (text) => {
      expect(parseChf(text)).toBeNull();
    },
  );
});

describe('rappenSchema', () => {
  it('explains what to type when the amount is missing', () => {
    const result = rappenSchema.safeParse(Number.NaN);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Enter an amount like 12.90');
  });
});
