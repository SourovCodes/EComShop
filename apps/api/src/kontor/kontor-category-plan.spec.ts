import { CATEGORY_MAX } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import {
  type LocalCategory,
  planKontorCategories,
} from './kontor-category-plan.js';
import { decodeEntities, type KontorCategory } from './kontor.client.js';

const k = (
  id: string,
  name: string,
  parentId: string | null = null,
): KontorCategory => ({ id, name, parentId });

const here = (
  id: string,
  name: string,
  kontorCategoryId: string | null,
  parentId: string | null = null,
  productCount = 0,
): LocalCategory => ({
  id,
  name,
  slug: name.toLowerCase(),
  kontorCategoryId,
  parentId,
  productCount,
});

describe('planKontorCategories', () => {
  it('adds everything to an empty shop, parents first', () => {
    const plan = planKontorCategories(
      [k('B', 'Bären', 'A'), k('A', 'Tiere'), k('wc-1', 'Neu')],
      [],
    );
    expect(
      plan.categories.map((c) => [c.kontorId, c.depth, c.categoryId]),
    ).toEqual([
      ['A', 0, null],
      ['B', 1, null],
      ['wc-1', 0, null],
    ]);
    expect(plan.counts).toEqual({
      new: 3,
      renamed: 0,
      moved: 0,
      deleted: 0,
      kept: 0,
      unchanged: 0,
    });
    expect(plan.warnings).toEqual([]);
  });

  it('matches by Kontor id: renames and moves follow Kontor', () => {
    const plan = planKontorCategories(
      [k('A', 'Tiere'), k('C', 'Wald'), k('B', 'Bären neu', 'C')],
      [
        here('a', 'Tiere', 'A'),
        here('c', 'Wald', 'C'),
        here('b', 'Bären', 'B', 'a'),
      ],
    );
    const b = plan.categories.find((c) => c.kontorId === 'B');
    expect(b).toMatchObject({
      categoryId: 'b',
      renamedFrom: 'Bären',
      moved: true,
      movedFrom: 'Tiere',
    });
    expect(plan.counts).toMatchObject({
      new: 0,
      renamed: 1,
      moved: 1,
      unchanged: 2,
    });
  });

  it('moves a category under a parent that is new', () => {
    const plan = planKontorCategories(
      [k('N', 'Neu'), k('B', 'Bären', 'N')],
      [here('b', 'Bären', 'B')],
    );
    expect(plan.categories[1]).toMatchObject({
      categoryId: 'b',
      moved: true,
      movedFrom: null,
    });
  });

  it('leaves categories made here alone', () => {
    const plan = planKontorCategories(
      [k('A', 'Tiere')],
      [here('a', 'Tiere', 'A'), here('m', 'Mine', null)],
    );
    expect(plan.removed).toEqual([]);
    expect(plan.counts.unchanged).toBe(1);
  });

  it('deletes removed categories only when nothing is left in them', () => {
    const plan = planKontorCategories(
      [k('S', 'Stays')],
      [
        // Empty: deleted.
        here('e', 'Empty', 'E'),
        // Has products: kept.
        here('p', 'Products', 'P', null, 3),
        // Its child Kontor still has moves away: deleted.
        here('m', 'Mover', 'M'),
        here('s', 'Stays', 'S', 'm'),
        // A category made here inside: kept.
        here('h', 'Holder', 'H'),
        here('x', 'Mine', null, 'h'),
        // Its removed child has products: both kept.
        here('o', 'Outer', 'O'),
        here('i', 'Inner', 'I', 'o', 1),
        // Its removed child is empty: both deleted.
        here('q', 'Outer2', 'Q'),
        here('r', 'Inner2', 'R', 'q'),
      ],
    );
    const result = Object.fromEntries(
      plan.removed.map((c) => [c.categoryId, c.deletable]),
    );
    expect(result).toEqual({
      e: true,
      p: false,
      m: true,
      h: false,
      o: false,
      i: false,
      q: true,
      r: true,
    });
    expect(plan.counts).toMatchObject({ deleted: 4, kept: 4 });
  });

  it('deletes nothing when Kontor sends no categories', () => {
    const plan = planKontorCategories([], [here('e', 'Empty', 'E')]);
    expect(plan.removed).toEqual([
      { categoryId: 'e', name: 'Empty', kontorId: 'E', deletable: false },
    ]);
    expect(plan.warnings).toHaveLength(1);
  });

  it('puts what it can’t follow at the top level, and says so', () => {
    const plan = planKontorCategories(
      [
        k('A', 'Tiere'),
        k('A', 'Twice'),
        k('O', 'Orphan', 'missing'),
        k('X', 'Loop X', 'Y'),
        k('Y', 'Loop Y', 'X'),
        k('Z', ''),
      ],
      [],
    );
    expect(plan.categories.map((c) => [c.kontorId, c.name, c.depth])).toEqual([
      ['A', 'Tiere', 0],
      ['O', 'Orphan', 0],
      ['X', 'Loop X', 0],
      ['Y', 'Loop Y', 1],
      ['Z', 'Z', 0],
    ]);
    expect(plan.warnings).toHaveLength(4);
  });
});

describe('planKontorCategories: loops', () => {
  it('leaves a category under a loop where it is', () => {
    const plan = planKontorCategories(
      [k('Z', 'Under', 'X'), k('X', 'Loop X', 'Y'), k('Y', 'Loop Y', 'X')],
      [],
    );
    expect(plan.categories.map((c) => [c.kontorId, c.depth])).toEqual([
      ['X', 0],
      ['Z', 1],
      ['Y', 1],
    ]);
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toContain('Loop X');
  });
});

describe('planKontorCategories: slugs', () => {
  it('numbers a new slug a sibling already has', () => {
    const plan = planKontorCategories(
      [k('A', 'Neu'), k('B', 'Neu!'), k('C', 'Kinder', 'A'), k('D', '???')],
      [here('m', 'Neu', null)],
    );
    expect(plan.categories.map((c) => [c.kontorId, c.slug])).toEqual([
      ['A', 'neu-2'],
      ['C', 'kinder'],
      ['B', 'neu-3'],
      ['D', 'category'],
    ]);
    expect(plan.warnings).toHaveLength(2);
  });

  it('keeps existing slugs, and frees those of deleted categories', () => {
    const plan = planKontorCategories(
      [k('A', 'Tiere neu'), k('N', 'Alt')],
      [here('a', 'Tiere', 'A'), here('o', 'Alt', 'OLD')],
    );
    expect(plan.categories.map((c) => c.slug)).toEqual(['tiere', 'alt']);
    expect(plan.warnings).toEqual([]);
  });

  it('counts kept categories as taken', () => {
    const plan = planKontorCategories(
      [k('N', 'Alt')],
      [here('o', 'Alt', 'OLD', null, 1)],
    );
    expect(plan.categories[0].slug).toBe('alt-2');
  });

  it('warns when a move would put two slugs side by side', () => {
    const plan = planKontorCategories(
      [k('P', 'Parent'), k('B', 'Bären', 'P')],
      [
        here('p', 'Parent', 'P'),
        here('x', 'Bären', null, 'p'),
        here('b', 'Bären', 'B'),
      ],
    );
    expect(plan.warnings).toEqual([]);
    expect(plan.blockers).toEqual([
      expect.stringContaining('same slug (bären)'),
    ]);
  });
});

describe('planKontorCategories: blockers', () => {
  it('blocks a sync past the category limit', () => {
    const many = Array.from({ length: CATEGORY_MAX }, (_, i) =>
      k(`K${i}`, `Category ${i}`),
    );
    expect(planKontorCategories(many, []).blockers).toEqual([]);
    expect(
      planKontorCategories(many, [here('m', 'Mine', null)]).blockers,
    ).toEqual([expect.stringContaining(`at most ${CATEGORY_MAX}`)]);
  });
});

describe('decodeEntities', () => {
  it.each([
    ['Spiele &amp; Puzzle', 'Spiele & Puzzle'],
    ['&lt;b&gt; &quot;x&quot; &#39;y&#39;', `<b> "x" 'y'`],
    ['M&#252;nze &#xE4;', 'Münze ä'],
    ['Fish &chips; &amp', 'Fish &chips; &amp'],
    ['&#0; &#x110000;', '&#0; &#x110000;'],
  ])('%s → %s', (text, decoded) => {
    expect(decodeEntities(text)).toBe(decoded);
  });
});
