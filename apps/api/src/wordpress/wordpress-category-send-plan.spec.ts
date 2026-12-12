import type { WooCategory } from './woocommerce.client.js';
import {
  categorySendFingerprint,
  categorySendHasWork,
  planWordPressCategorySend,
  type CategorySendInput,
  type SendCategory,
} from './wordpress-category-send-plan.js';

const ours = (
  id: string,
  name: string,
  parentId: string | null = null,
  position = 0,
  active = true,
): SendCategory => ({
  id,
  name,
  parentId,
  position,
  slug: name.toLowerCase(),
  active,
  image: null,
});
const woo = (
  id: number,
  name: string,
  parent = 0,
  menuOrder = 0,
): WooCategory => ({ id, name, parent, menuOrder, slug: `woo-${id}` });
const plan = (input: Partial<CategorySendInput>) =>
  planWordPressCategorySend({
    categories: [],
    wooCategories: [],
    links: [],
    ...input,
  });
const actions = (result: ReturnType<typeof plan>) =>
  result.items.map((item) => [item.path.join(' › '), item.action]);

describe('planWordPressCategorySend', () => {
  it('creates what WooCommerce lacks, parents first, with our slugs', () => {
    const result = plan({
      categories: [
        ours('kids', 'Kinder', 'books', 1),
        ours('books', 'Bücher'),
        ours('novels', 'Romane', 'books', 0),
      ],
    });
    expect(actions(result)).toEqual([
      ['Bücher', 'create'],
      ['Bücher › Romane', 'create'],
      ['Bücher › Kinder', 'create'],
    ]);
    expect(result.creates.map((c) => [c.id, c.parentId, c.slug])).toEqual([
      ['books', null, 'bücher'],
      ['novels', 'books', 'romane'],
      ['kids', 'books', 'kinder'],
    ]);
    expect(categorySendHasWork(result)).toBe(true);
  });

  it('links WooCommerce’s by their names, updating what differs', () => {
    const result = plan({
      categories: [
        ours('books', 'Bücher'),
        ours('novels', 'Romane', 'books', 1),
      ],
      wooCategories: [
        woo(1, 'bücher'), // case differs: renamed
        woo(2, 'Romane', 1, 1),
        woo(3, 'Uncategorized'),
      ],
    });
    expect(actions(result)).toEqual([
      ['Bücher', 'update'],
      ['Bücher › Romane', 'link'],
    ]);
    expect(result.items[0].changes).toEqual({
      renamedFrom: 'bücher',
      moved: false,
      reordered: false,
      picture: false,
    });
    expect(result.links).toEqual([
      { id: 'books', wooId: 1 },
      { id: 'novels', wooId: 2 },
    ]);
    expect(result.leftAlone.items).toEqual([
      { path: ['Uncategorized'], id: null, wooId: 3 },
    ]);
    expect(result.counts).toMatchObject({ update: 1, link: 1, leftAlone: 1 });
  });

  it('follows links: renamed and moved here, renamed and moved there', () => {
    const result = plan({
      categories: [
        ours('a', 'Alpha'),
        ours('b', 'Beta (new name)', 'a', 3),
        ours('c', 'Gamma', null, 1),
      ],
      wooCategories: [woo(1, 'Alpha'), woo(2, 'Beta'), woo(3, 'Gamma', 0, 1)],
      links: [
        { wooId: 1, categoryId: 'a' },
        { wooId: 2, categoryId: 'b' },
        { wooId: 3, categoryId: 'c' },
      ],
    });
    expect(actions(result)).toEqual([
      ['Alpha', 'unchanged'],
      ['Alpha › Beta (new name)', 'update'],
      ['Gamma', 'unchanged'],
    ]);
    expect(result.items[1].changes).toEqual({
      renamedFrom: 'Beta',
      moved: true,
      reordered: true,
      picture: false,
    });
    expect(result.updates).toEqual([
      {
        id: 'b',
        image: null,
        wooId: 2,
        parentId: 'a',
        name: 'Beta (new name)',
        position: 3,
        path: ['Alpha', 'Beta (new name)'],
      },
    ]);
  });

  it('marks a linked child of a new parent as moved', () => {
    const result = plan({
      categories: [ours('p', 'Parent'), ours('c', 'Child', 'p')],
      wooCategories: [woo(5, 'Child')],
      links: [{ wooId: 5, categoryId: 'c' }],
    });
    expect(actions(result)).toEqual([
      ['Parent', 'create'],
      ['Parent › Child', 'update'],
    ]);
    expect(result.items[1].changes?.moved).toBe(true);
  });

  it('leaves inactive ones out, and deletes those sent before', () => {
    const result = plan({
      categories: [
        ours('off', 'Off', null, 0, false),
        ours('under', 'Under', 'off'),
        ours('gone', 'Was sent', null, 1, false),
      ],
      wooCategories: [woo(7, 'Was sent'), woo(8, 'Off')],
      links: [{ wooId: 7, categoryId: 'gone' }],
    });
    expect(actions(result)).toEqual([
      ['Off', 'skip'],
      ['Off › Under', 'skip'],
      ['Was sent', 'delete'],
    ]);
    expect(result.deletes).toEqual([{ wooId: 7, path: ['Was sent'] }]);
    // WooCommerce's "Off" was never sent: left alone, not deleted.
    expect(result.leftAlone.items.map((c) => c.wooId)).toEqual([8]);
  });

  it('deletes there what was sent and then deleted here', () => {
    const result = plan({
      wooCategories: [woo(1, 'Old'), woo(2, 'Child', 1)],
      links: [
        { wooId: 1, categoryId: null },
        { wooId: 2, categoryId: null },
      ],
    });
    expect(result.deletes).toEqual([
      { wooId: 1, path: ['Old'] },
      { wooId: 2, path: ['Old', 'Child'] },
    ]);
    expect(result.counts.delete).toBe(2);
  });

  it('forgets links to categories deleted in WooCommerce, and creates again', () => {
    const result = plan({
      categories: [ours('a', 'Alpha')],
      links: [{ wooId: 99, categoryId: 'a' }],
    });
    expect(result.staleLinks).toEqual([99]);
    expect(actions(result)).toEqual([['Alpha', 'create']]);
  });

  it('finds a child under its linked parent renamed in WooCommerce', () => {
    const result = plan({
      categories: [ours('books', 'Bücher'), ours('novels', 'Romane', 'books')],
      wooCategories: [woo(1, 'Books'), woo(2, 'Romane', 1)],
      links: [{ wooId: 1, categoryId: 'books' }],
    });
    expect(actions(result)).toEqual([
      ['Bücher', 'update'],
      ['Bücher › Romane', 'link'],
    ]);
    expect(result.links).toEqual([{ id: 'novels', wooId: 2 }]);
    expect(result.creates).toEqual([]);
  });

  it('sends a picture once: with a create, when new or changed, not again', () => {
    const picture = (key: string) => ({ key, url: `https://media/${key}` });
    const result = plan({
      categories: [
        { ...ours('books', 'Bücher'), image: picture('b1') },
        { ...ours('toys', 'Spielzeug', null, 1), image: picture('t2') },
        { ...ours('pens', 'Stifte', null, 2), image: picture('p1') },
        { ...ours('maps', 'Karten', null, 3), image: null },
      ],
      wooCategories: [
        woo(1, 'Spielzeug', 0, 1),
        woo(2, 'Stifte', 0, 2),
        woo(3, 'Karten', 0, 3),
      ],
      links: [
        { wooId: 1, categoryId: 'toys', imageKey: 't1' },
        { wooId: 2, categoryId: 'pens', imageKey: 'p1' },
        { wooId: 3, categoryId: 'maps', imageKey: null },
      ],
    });
    expect(actions(result)).toEqual([
      ['Bücher', 'create'],
      ['Spielzeug', 'update'],
      ['Stifte', 'unchanged'],
      ['Karten', 'unchanged'],
    ]);
    expect(result.creates[0].image).toEqual(picture('b1'));
    expect(result.updates[0]).toMatchObject({
      id: 'toys',
      image: picture('t2'),
    });
    expect(result.items[1].changes).toMatchObject({
      picture: true,
      moved: false,
    });
  });

  it('blocks two active siblings of one name', () => {
    const result = plan({
      categories: [
        ours('a', 'Tools'),
        ours('b', 'tools ', null, 1),
        ours('c', 'TOOLS', null, 2, false),
      ],
    });
    expect(result.blockers).toHaveLength(1);
    expect(result.blockers[0]).toContain('“Tools” and “tools ”');
  });

  it('has nothing to do when all is sent, and a stable fingerprint', () => {
    const input = {
      categories: [ours('a', 'Alpha')],
      wooCategories: [woo(1, 'Alpha')],
      links: [{ wooId: 1, categoryId: 'a' }],
    };
    expect(categorySendHasWork(plan(input))).toBe(false);
    expect(categorySendFingerprint(plan(input))).toBe(
      categorySendFingerprint(plan(input)),
    );
    expect(
      categorySendFingerprint(
        plan({ ...input, categories: [ours('a', 'Alpha 2')] }),
      ),
    ).not.toBe(categorySendFingerprint(plan(input)));
  });
});
