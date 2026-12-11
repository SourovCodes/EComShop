import type { KontorCategoryAsSent } from './kontor.client.js';
import {
  type SendLocalCategory,
  planKontorSend,
  sendChanges,
  sendFingerprint,
  sendMismatches,
} from './kontor-send-plan.js';

const inKontor = (
  id: string,
  parentId: string | null,
  name: string,
  sentName = name,
): KontorCategoryAsSent => ({
  id,
  parentId,
  name,
  sent: { id, parentId: parentId ?? '', name: sentName },
});

const here = (
  id: string,
  parentId: string | null,
  name: string,
  kontorCategoryId: string | null = null,
): SendLocalCategory => ({ id, parentId, name, kontorCategoryId });

describe('planKontorSend', () => {
  it('sends the tree as it is here, parents first, and lists what changes', () => {
    const kontor = [
      inKontor('K1', null, 'Toys & Games', 'Toys &amp; Games'),
      inKontor('K2', 'K1', 'Puzzles'),
      inKontor('K3', null, 'Old'),
      inKontor('K4', null, 'Gone'),
    ];
    const local = [
      here('a', null, 'Toys & Games', 'K1'),
      here('c', null, 'Older', 'K3'),
      here('b', 'c', 'Puzzles', 'K2'),
      here('n', 'a', 'New one'),
    ];
    const plan = planKontorSend(kontor, local);
    expect(plan.tree).toEqual([
      // Unchanged: Kontor's own name, as it sent it.
      { katid: 'K1', katidparent: '', katname: 'Toys &amp; Games' },
      { katid: 'n', katidparent: 'K1', katname: 'New one' },
      { katid: 'K3', katidparent: '', katname: 'Older' },
      { katid: 'K2', katidparent: 'K3', katname: 'Puzzles' },
    ]);
    expect(plan.categories.map((c) => [c.name, c.change, c.depth])).toEqual([
      ['Toys & Games', 'unchanged', 0],
      ['New one', 'new', 1],
      ['Older', 'renamed', 0],
      ['Puzzles', 'moved', 1],
    ]);
    expect(plan.categories[2].renamedFrom).toBe('Old');
    expect(plan.categories[3].movedFrom).toBe('Toys & Games');
    expect(plan.deleted).toEqual([{ kontorId: 'K4', name: 'Gone' }]);
    expect(plan.counts).toEqual({
      new: 1,
      renamed: 1,
      moved: 1,
      deleted: 1,
      unchanged: 1,
    });
    expect(plan.link).toEqual([{ categoryId: 'n', kontorId: 'n' }]);
    expect(plan.blockers).toEqual([]);
    expect(sendChanges(plan)).toBe(true);
  });

  it('matches Kontor ids ignoring case and sends them as Kontor has them', () => {
    const plan = planKontorSend(
      [inKontor('ABC-1', null, 'Top')],
      [here('abc-1', null, 'Top')],
    );
    expect(plan.tree).toEqual([
      { katid: 'ABC-1', katidparent: '', katname: 'Top' },
    ]);
    expect(plan.categories[0].change).toBe('unchanged');
    expect(plan.link).toEqual([{ categoryId: 'abc-1', kontorId: 'ABC-1' }]);
    expect(sendChanges(plan)).toBe(false);
  });

  it('never sends an empty tree', () => {
    const plan = planKontorSend([inKontor('K1', null, 'Top')], []);
    expect(plan.blockers).toHaveLength(1);
    expect(plan.deleted).toHaveLength(1);
  });

  it('blocks two categories with the same Kontor id', () => {
    const plan = planKontorSend(
      [],
      [here('a', null, 'A', 'K1'), here('b', null, 'B', 'k1')],
    );
    expect(plan.blockers[0]).toContain('both have the Kontor ID');
  });

  it('fingerprints what Kontor would get', () => {
    const local = [here('a', null, 'A')];
    const one = sendFingerprint(planKontorSend([], local));
    expect(sendFingerprint(planKontorSend([], local))).toBe(one);
    expect(
      sendFingerprint(planKontorSend([], [here('a', null, 'B')])),
    ).not.toBe(one);
    expect(
      sendFingerprint(planKontorSend([inKontor('X', null, 'X')], local)),
    ).not.toBe(one);
  });
});

describe('sendMismatches', () => {
  const sent = [
    { katid: 'K1', katidparent: '', katname: 'A &amp; B' },
    { katid: 'K2', katidparent: 'K1', katname: 'C' },
  ];
  const names = new Map([
    ['K1', 'A & B'],
    ['K2', 'C'],
  ]);

  it('is empty when Kontor has exactly what was sent', () => {
    expect(
      sendMismatches(sent, names, [
        { id: 'k1', parentId: null, name: 'A & B' },
        { id: 'K2', parentId: 'K1', name: 'C' },
      ]),
    ).toEqual([]);
  });

  it('names what differs', () => {
    expect(
      sendMismatches(sent, names, [
        { id: 'K1', parentId: null, name: 'A' },
        { id: 'K9', parentId: null, name: 'Extra' },
      ]),
    ).toEqual([
      '“A & B” is called “A” in Kontor',
      '“C” is missing in Kontor',
      '“Extra” is still in Kontor',
    ]);
  });
});
