import { describe, expect, it } from 'vitest';
import {
  type LocalManufacturer,
  manufacturerPlanFingerprint,
  planKontorManufacturers,
} from './kontor-manufacturer-plan.js';

const here = (
  id: string,
  kontorId: string,
  name: string,
  productCount = 0,
  inKontor = true,
  imageKey: string | null = null,
): LocalManufacturer => ({
  id,
  kontorId,
  name,
  productCount,
  inKontor,
  imageKey,
});

describe('planKontorManufacturers', () => {
  it('adds new ones, renames, keeps used ones and deletes unused ones', () => {
    const plan = planKontorManufacturers(
      [
        { id: '075', name: 'Die Spiegelburg' },
        { id: '75', name: 'Crazy Three' },
        { id: '1', name: 'Papo' },
      ],
      [
        here('m1', '1', 'papo'),
        here('m2', '075', 'Die Spiegelburg'),
        here('m3', '99', 'Gone, used', 4),
        here('m4', '98', 'Gone, unused'),
      ],
    );
    expect(plan.manufacturers).toEqual([
      {
        kontorId: '75',
        name: 'Crazy Three',
        manufacturerId: null,
        renamedFrom: null,
        returned: false,
      },
      {
        kontorId: '075',
        name: 'Die Spiegelburg',
        manufacturerId: 'm2',
        renamedFrom: null,
        returned: false,
      },
      {
        kontorId: '1',
        name: 'Papo',
        manufacturerId: 'm1',
        renamedFrom: 'papo',
        returned: false,
      },
    ]);
    expect(plan.removed).toEqual([
      {
        manufacturerId: 'm4',
        name: 'Gone, unused',
        kontorId: '98',
        productCount: 0,
        hasImage: false,
        deletable: true,
        alreadyKept: false,
      },
      {
        manufacturerId: 'm3',
        name: 'Gone, used',
        kontorId: '99',
        productCount: 4,
        hasImage: false,
        deletable: false,
        alreadyKept: false,
      },
    ]);
    expect(plan.counts).toEqual({
      new: 1,
      renamed: 1,
      returned: 0,
      unchanged: 1,
      deleted: 1,
      kept: 1,
    });
    expect(plan.warnings).toEqual([]);
  });

  it('takes back one Kontor has again, and marks ones already kept', () => {
    const plan = planKontorManufacturers(
      [{ id: '5', name: 'Back' }],
      [
        here('m1', '5', 'Back', 2, false),
        here('m2', '6', 'Still gone', 1, false),
      ],
    );
    expect(plan.manufacturers[0].returned).toBe(true);
    expect(plan.removed[0].alreadyKept).toBe(true);
    expect(plan.counts).toMatchObject({ returned: 1, unchanged: 0, kept: 1 });
  });

  it('counts one back under a new name once, as back', () => {
    const plan = planKontorManufacturers(
      [{ id: '5', name: 'New name' }],
      [here('m1', '5', 'Old name', 1, false)],
    );
    expect(plan.manufacturers[0]).toMatchObject({
      renamedFrom: 'Old name',
      returned: true,
    });
    expect(plan.counts).toMatchObject({ returned: 1, renamed: 0 });
  });

  it('warns about repeated ids, empty and long names', () => {
    const plan = planKontorManufacturers(
      [
        { id: '23', name: 'Spielzeug 3 AG' },
        { id: '23', name: 'Again' },
        { id: '31', name: 'Spielzeug 3 AG' },
        { id: '40', name: '' },
        { id: '41', name: 'x'.repeat(250) },
      ],
      [],
    );
    expect(plan.manufacturers.map((m) => [m.kontorId, m.name.length])).toEqual([
      ['40', 2],
      ['23', 14],
      ['31', 14],
      ['41', 200],
    ]);
    expect(plan.warnings).toHaveLength(3);
    expect(plan.warnings[0]).toContain('23 more than once');
  });

  it('keeps an unused one that has a picture', () => {
    const plan = planKontorManufacturers(
      [{ id: '1', name: 'Papo' }],
      [
        here('m1', '1', 'Papo'),
        here('m2', '2', 'With logo', 0, true, 'manufacturers/m2/a.png'),
      ],
    );
    expect(plan.removed).toEqual([
      expect.objectContaining({
        manufacturerId: 'm2',
        hasImage: true,
        deletable: false,
      }),
    ]);
    expect(plan.counts).toMatchObject({ deleted: 0, kept: 1 });
  });

  it('deletes nothing when Kontor sends no manufacturers', () => {
    const plan = planKontorManufacturers([], [here('m1', '1', 'Papo')]);
    expect(plan.removed[0].deletable).toBe(false);
    expect(plan.counts.deleted).toBe(0);
  });

  it('fingerprints what the plan would do', () => {
    const local = [here('m1', '1', 'Papo')];
    const a = planKontorManufacturers([{ id: '1', name: 'Papo' }], local);
    const b = planKontorManufacturers([{ id: '1', name: 'Papo 2' }], local);
    expect(manufacturerPlanFingerprint(a)).toBe(
      manufacturerPlanFingerprint(
        planKontorManufacturers([{ id: '1', name: 'Papo' }], local),
      ),
    );
    expect(manufacturerPlanFingerprint(a)).not.toBe(
      manufacturerPlanFingerprint(b),
    );
  });
});
