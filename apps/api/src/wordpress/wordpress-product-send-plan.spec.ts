import type { WooProduct } from './woocommerce.client.js';
import {
  planWordPressProductSend,
  wooPrice,
  type ProductSendInput,
  type SendProduct,
} from './wordpress-product-send-plan.js';

const ours = (
  id: string,
  sku: string,
  extra: Partial<SendProduct> = {},
): SendProduct => ({
  id,
  sku,
  name: `Name ${sku}`,
  shortDescription: '',
  longDescription: '<p>Long</p>',
  price: 1250,
  stock: 3,
  active: true,
  categoryIds: [],
  images: [],
  ...extra,
});
const woo = (
  id: number,
  sku: string,
  type = 'simple',
  slug = sku.toLowerCase(),
): WooProduct => ({
  id,
  sku,
  name: sku,
  status: 'publish',
  type,
  slug,
});
const plan = (input: Partial<ProductSendInput>) =>
  planWordPressProductSend({
    kind: 'full',
    products: [],
    wooProducts: [],
    trashed: [],
    links: [],
    categoryWoo: new Map(),
    imageMedia: new Map(),
    ...input,
  });
const actions = (result: ReturnType<typeof plan>) =>
  result.items.map((item) => [item.sku, item.action, item.wooId]);

describe('planWordPressProductSend', () => {
  it('takes over by SKU (case ignored, lowest id), restores from trash, creates the rest', () => {
    const result = plan({
      products: [ours('a', 'abc-1'), ours('b', 'B-2'), ours('c', 'C-3')],
      wooProducts: [woo(9, 'ABC-1'), woo(5, 'abc-1'), woo(7, 'other')],
      trashed: [woo(11, 'b-2')],
    });
    expect(actions(result)).toEqual([
      ['abc-1', 'update', 5],
      ['B-2', 'restore', 11],
      ['C-3', 'create', null],
    ]);
    expect(result.items[2].write).toMatchObject({ type: 'simple' });
    expect(result.items[0].write.type).toBeUndefined();
  });

  it('sends the shop’s fields: price as text, stock, private when inactive, sent categories', () => {
    const result = plan({
      products: [
        ours('a', 'A', {
          price: 1999,
          active: false,
          categoryIds: ['books', 'unsent', 'novels'],
        }),
        ours('b', 'B', { price: null }),
      ],
      categoryWoo: new Map([
        ['novels', 40],
        ['books', 12],
      ]),
    });
    expect(result.items[0].write).toEqual({
      type: 'simple',
      name: 'Name A',
      status: 'private',
      sku: 'A',
      regular_price: '19.99',
      description: '<p>Long</p>',
      short_description: '',
      manage_stock: true,
      stock_quantity: 3,
      categories: [{ id: 12 }, { id: 40 }],
    });
    expect(result.items[1].write.regular_price).toBe('');
    expect(wooPrice(5)).toBe('0.05');
  });

  it('sends our images, by media id once uploaded; none keeps WooCommerce’s', () => {
    const images = [
      { id: 'i1', url: 'https://media/i1.jpg', alt: 'Front' },
      { id: 'i2', url: 'https://media/i2.jpg', alt: '' },
    ];
    const first = plan({ products: [ours('a', 'A', { images })] });
    expect(first.items[0].write.images).toEqual([
      { src: 'https://media/i1.jpg', alt: 'Front' },
      { src: 'https://media/i2.jpg', alt: '' },
    ]);
    expect(first.items[0].imageIds).toEqual(['i1', 'i2']);
    const later = plan({
      products: [ours('a', 'A', { images })],
      imageMedia: new Map([['i1', 501]]),
    });
    expect(later.items[0].write.images).toEqual([
      { id: 501, alt: 'Front' },
      { src: 'https://media/i2.jpg', alt: '' },
    ]);
    // Uploaded or not, the same images hash the same.
    expect(later.items[0].hash).toBe(first.items[0].hash);
    expect(
      plan({ products: [ours('b', 'B')] }).items[0].write,
    ).not.toHaveProperty('images');
  });

  it('follows links, restores a linked product from trash, forgets one deleted for good', () => {
    const result = plan({
      products: [ours('a', 'A'), ours('b', 'B'), ours('c', 'C')],
      wooProducts: [woo(3, 'renamed-there'), woo(8, 'C')],
      trashed: [woo(4, 'B')],
      links: [
        { productId: 'a', wooId: 3, sentHash: 'x' },
        { productId: 'b', wooId: 4, sentHash: 'x' },
        { productId: 'c', wooId: 99, sentHash: 'x' },
      ],
    });
    expect(actions(result)).toEqual([
      ['A', 'update', 3],
      ['B', 'restore', 4],
      ['C', 'update', 8],
    ]);
    expect(result.staleLinks).toEqual([99]);
  });

  it('never takes a WooCommerce product linked to another product', () => {
    const result = plan({
      products: [ours('a', 'A'), ours('b', 'A2')],
      wooProducts: [woo(3, 'A2')],
      links: [{ productId: 'a', wooId: 3, sentHash: 'x' }],
    });
    expect(actions(result)).toEqual([
      ['A', 'update', 3],
      ['A2', 'create', null],
    ]);
  });

  it('gives a restored product its address back without __trashed', () => {
    const result = plan({
      products: [ours('a', 'A'), ours('b', 'B')],
      trashed: [
        woo(4, 'A', 'simple', 'bleistift__trashed'),
        woo(5, 'B', 'simple', 'heft'),
      ],
    });
    expect(result.items.map((i) => [i.action, i.write.slug])).toEqual([
      ['restore', 'bleistift'],
      ['restore', undefined],
    ]);
  });

  it('leaves products of another type alone, with a problem', () => {
    const result = plan({
      products: [ours('a', 'A')],
      wooProducts: [woo(3, 'A', 'variable')],
    });
    expect(result.items).toEqual([]);
    expect(result.problems).toEqual([
      expect.stringContaining('#3 is a variable product'),
    ]);
  });

  it('skips what is unchanged in a changes run, never in a full one', () => {
    const first = plan({
      products: [ours('a', 'A')],
      wooProducts: [woo(3, 'A')],
    });
    const links = [{ productId: 'a', wooId: 3, sentHash: first.items[0].hash }];
    const input = {
      products: [ours('a', 'A')],
      wooProducts: [woo(3, 'A')],
      links,
    };
    expect(plan({ ...input, kind: 'changes' })).toMatchObject({
      items: [],
      unchanged: 1,
    });
    expect(plan({ ...input, kind: 'full' }).items).toHaveLength(1);
    const changed = plan({
      ...input,
      kind: 'changes',
      products: [ours('a', 'A', { stock: 4 })],
    });
    expect(actions(changed)).toEqual([['A', 'update', 3]]);
  });
});
