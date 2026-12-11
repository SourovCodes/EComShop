import type { Category } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import {
  arrange,
  buildTree,
  deleteEffects,
  findNode,
  flatten,
  moveCategory,
  lastCategoryShop,
  parseCategorySearch,
  rememberCategoryShop,
  placementOf,
  projectDrop,
  selfAndBelow,
  visibleItems,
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
  kontorCategoryId: null,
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

describe('the last shop shown', () => {
  function memoryStorage(): Storage {
    const items = new Map<string, string>();
    return {
      get length() {
        return items.size;
      },
      clear: () => items.clear(),
      getItem: (key) => items.get(key) ?? null,
      key: (index) => [...items.keys()][index] ?? null,
      removeItem: (key) => void items.delete(key),
      setItem: (key, value) => void items.set(key, value),
    };
  }

  it('remembers a shop and forgets it', () => {
    const storage = memoryStorage();
    expect(lastCategoryShop(storage)).toBeUndefined();
    rememberCategoryShop(shopId, storage);
    expect(lastCategoryShop(storage)).toBe(shopId);
    rememberCategoryShop(undefined, storage);
    expect(lastCategoryShop(storage)).toBeUndefined();
  });

  it('ignores a stored value that is not a shop id', () => {
    const storage = memoryStorage();
    storage.setItem('ecomshop.categories.shop', 'nope');
    expect(lastCategoryShop(storage)).toBeUndefined();
  });

  it('copes with storage that refuses writes', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(() => rememberCategoryShop(shopId, storage)).not.toThrow();
  });

  it('copes with storage that refuses reads', () => {
    const storage = memoryStorage();
    storage.getItem = () => {
      throw new Error('SecurityError');
    };
    expect(lastCategoryShop(storage)).toBeUndefined();
  });
});

describe('dragging in the tree', () => {
  // A ┬ A1 ┬ A1a
  //   │    └ A1b
  //   └ A2
  // B
  const a = category('A', null, 0);
  const b = category('B', null, 1);
  const a1 = category('A1', a.id, 0);
  const a2 = category('A2', a.id, 1);
  const a1a = category('A1a', a1.id, 0);
  const a1b = category('A1b', a1.id, 1);
  const all = [a, b, a1, a2, a1a, a1b];
  const tree = buildTree(all);
  const placement = placementOf(tree);
  const names = (list: { id: string }[]) =>
    list.map((item) => all.find((each) => each.id === item.id)!.name);
  const shape = (categories: Category[]) =>
    flatten(buildTree(categories)).map(
      (node) => `${'-'.repeat(node.depth)}${node.name}`,
    );

  it('lists the tree depth first, without what is folded or dragged', () => {
    expect(names(placement)).toEqual(['A', 'A1', 'A1a', 'A1b', 'A2', 'B']);
    expect(names(visibleItems(tree, new Set([a1.id])))).toEqual([
      'A',
      'A1',
      'A2',
      'B',
    ]);
  });

  it('arranges by placement: parents and places', () => {
    const moved = arrange(all, [
      { id: b.id, parentId: null },
      { id: a.id, parentId: b.id },
    ]);
    expect(moved.find((each) => each.id === a.id)).toMatchObject({
      parentId: b.id,
      position: 0,
    });
    // Not listed: its own place, after the listed ones.
    expect(moved.find((each) => each.id === a2.id)?.position).toBe(3);
  });

  describe('projectDrop', () => {
    const items = visibleItems(tree, new Set([a1.id])); // A, A1, A2, B
    const indent = 24;

    it('keeps the indent when dragged straight down', () => {
      // A2 below B, still one level in: under B.
      expect(projectDrop(items, a2.id, b.id, 0, indent)).toEqual({
        depth: 1,
        parentId: b.id,
      });
      // Dragged left too: the top level, after B.
      expect(projectDrop(items, a2.id, b.id, -24, indent)).toEqual({
        depth: 0,
        parentId: null,
      });
    });

    it('goes a level deeper when dragged right, under the row above', () => {
      expect(projectDrop(items, a2.id, a2.id, 24, indent)).toEqual({
        depth: 2,
        parentId: a1.id,
      });
      // Never more than one deeper than the row above.
      expect(projectDrop(items, a2.id, a2.id, 200, indent).depth).toBe(2);
    });

    it('goes up a level when dragged left', () => {
      expect(projectDrop(items, a2.id, a2.id, -24, indent)).toEqual({
        depth: 0,
        parentId: null,
      });
    });

    it("can't leave the row below without its parent", () => {
      // A1 dragged left in place: A2 below stays under A, so A1 does too.
      expect(projectDrop(items, a1.id, a1.id, -24, indent)).toEqual({
        depth: 1,
        parentId: a.id,
      });
    });

    it("finds the parent of a shallower ancestor's level", () => {
      const open = visibleItems(tree, new Set()); // A A1 A1a A1b A2 B
      // B dropped right after A1b at depth 1: a sibling of A1, under A.
      expect(projectDrop(open, b.id, b.id, 24, indent)).toEqual({
        depth: 1,
        parentId: a.id,
      });
    });
  });

  describe('moveCategory', () => {
    it('moves a category with what is under it', () => {
      // A1 to the top level, after B.
      const next = moveCategory(all, placement, a1.id, b.id, null);
      expect(shape(arrange(all, next))).toEqual([
        'A',
        '-A2',
        'B',
        'A1',
        '-A1a',
        '-A1b',
      ]);
    });

    it('nests a category under the one above', () => {
      const next = moveCategory(all, placement, b.id, b.id, a2.id);
      expect(shape(arrange(all, next))).toEqual([
        'A',
        '-A1',
        '--A1a',
        '--A1b',
        '-A2',
        '--B',
      ]);
    });

    it('moves up within a level', () => {
      const next = moveCategory(all, placement, a2.id, a1.id, a.id);
      expect(shape(arrange(all, next))).toEqual([
        'A',
        '-A2',
        '-A1',
        '--A1a',
        '--A1b',
        'B',
      ]);
    });
  });
});

describe('deleteEffects', () => {
  const tree = (list: Category[]) => buildTree(list);
  const withProducts = (each: Category, productCount: number): Category => ({
    ...each,
    productCount,
  });

  it('says nothing more for an empty category', () => {
    const lone = category('Lone', null, 0);
    const nodes = tree([lone]);
    expect(deleteEffects(nodes, findNode(nodes, lone.id)!)).toEqual([]);
  });

  it('names its products for a category with none under it', () => {
    const one = withProducts(category('One', null, 0), 1);
    const many = withProducts(category('Many', null, 1), 3);
    const nodes = tree([one, many]);
    expect(deleteEffects(nodes, findNode(nodes, one.id)!)).toEqual([
      'Its 1 product stays, only taken out of it.',
    ]);
    expect(deleteEffects(nodes, findNode(nodes, many.id)!)).toEqual([
      'Its 3 products stay, only taken out of it.',
    ]);
  });

  it('counts every category under it, and products anywhere in them', () => {
    const top = category('Top', null, 0);
    const child = category('Child', top.id, 0);
    const grandchild = withProducts(category('Grandchild', child.id, 0), 2);
    let nodes = tree([top, child]);
    expect(deleteEffects(nodes, findNode(nodes, top.id)!)).toEqual([
      '1 subcategory under it is deleted too.',
    ]);
    nodes = tree([top, child, grandchild]);
    expect(deleteEffects(nodes, findNode(nodes, top.id)!)).toEqual([
      '2 subcategories under it are deleted too.',
      'Their products stay, only taken out of these categories.',
    ]);
  });
});
