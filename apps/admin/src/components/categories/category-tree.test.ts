import type { Category } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import {
  buildTree,
  findNode,
  flatten,
  parseCategorySearch,
  selfAndBelow,
} from './category-tree';

const shopId = '11111111-1111-4111-8111-111111111111';
let n = 0;
const category = (
  name: string,
  parentId: string | null,
  position: number,
  active = true,
): Category => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  shopId,
  parentId,
  position,
  name,
  slug: name.toLowerCase(),
  active,
  childCount: 0,
  productCount: 0,
  image: null,
});

describe('buildTree', () => {
  const maths = category('Mathe', null, 1, false);
  const games = category('Spiele', null, 0);
  const algebra = category('Algebra', maths.id, 1);
  const geo = category('Geometrie', maths.id, 0);
  const compass = category('Zirkel', geo.id, 0);
  // API order: by parent, then position (here shuffled on purpose).
  const tree = buildTree([compass, algebra, maths, geo, games]);

  it('nests by parent and sorts each level by position', () => {
    expect(flatten(tree).map((node) => `${node.depth}:${node.name}`)).toEqual([
      '0:Spiele',
      '0:Mathe',
      '1:Geometrie',
      '2:Zirkel',
      '1:Algebra',
    ]);
  });

  it('builds slug paths and marks what an inactive parent hides', () => {
    const zirkel = findNode(tree, compass.id);
    expect(zirkel).toMatchObject({
      path: '/mathe/geometrie/zirkel',
      trail: 'Mathe › Geometrie › Zirkel',
      hiddenByParent: true,
    });
    expect(findNode(tree, maths.id)?.hiddenByParent).toBe(false);
    expect(findNode(tree, games.id)?.hiddenByParent).toBe(false);
  });

  it('lists a category and everything under it', () => {
    const node = findNode(tree, maths.id)!;
    expect(selfAndBelow(node)).toEqual(
      new Set([maths.id, geo.id, compass.id, algebra.id]),
    );
  });

  it('puts a category whose parent is missing on the top level', () => {
    const orphan = category('Lost', '99999999-9999-4999-8999-999999999999', 0);
    expect(buildTree([orphan]).map((node) => node.name)).toEqual(['Lost']);
  });
});

describe('parseCategorySearch', () => {
  it('keeps a shop id and drops anything else', () => {
    expect(parseCategorySearch({ shop: shopId })).toEqual({ shop: shopId });
    expect(parseCategorySearch({ shop: 'nope' })).toEqual({});
    expect(parseCategorySearch({ shop: 3 })).toEqual({});
  });
});
