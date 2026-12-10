import { describe, expect, it } from 'vitest';
import {
  PRODUCT_IMAGE_ALT_MAX,
  PRODUCT_IMAGE_MAX,
  productImageAltSchema,
  productImageOrderSchema,
} from './product-image.js';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe('productImageAltSchema', () => {
  it('trims and limits the text', () => {
    expect(productImageAltSchema.parse({ alt: '  Red pen ' })).toEqual({
      alt: 'Red pen',
    });
    expect(productImageAltSchema.parse({ alt: '' })).toEqual({ alt: '' });
    expect(
      productImageAltSchema.safeParse({
        alt: 'x'.repeat(PRODUCT_IMAGE_ALT_MAX + 1),
      }).success,
    ).toBe(false);
  });
});

describe('productImageOrderSchema', () => {
  it('takes up to PRODUCT_IMAGE_MAX ids', () => {
    expect(productImageOrderSchema.parse({ ids: [id(2), id(1)] })).toEqual({
      ids: [id(2), id(1)],
    });
    expect(productImageOrderSchema.safeParse({ ids: ['nope'] }).success).toBe(
      false,
    );
    expect(
      productImageOrderSchema.safeParse({
        ids: Array.from({ length: PRODUCT_IMAGE_MAX + 1 }, () => id(1)),
      }).success,
    ).toBe(false);
  });
});
