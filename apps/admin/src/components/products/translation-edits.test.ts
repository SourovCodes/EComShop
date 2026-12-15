import type { ProductTranslation } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import {
  changedLocales,
  editsSince,
  fieldErrors,
  isEmptyTranslation,
  pendingEdits,
  withEdit,
  withEdits,
} from './translation-edits';

const none = { b2c: '', b2b: '', edu: '' };
const empty: ProductTranslation = {
  name: none,
  shortDescription: none,
  longDescription: none,
};
const saved = {
  fr: { ...empty, name: { ...none, b2c: 'Dé' } },
  it: empty,
  en: empty,
};

describe('translation edits', () => {
  it('knows a language with nothing filled in', () => {
    expect(isEmptyTranslation(empty)).toBe(true);
    expect(isEmptyTranslation(saved.fr)).toBe(false);
    expect(
      isEmptyTranslation({ ...empty, longDescription: { ...none, edu: 'x' } }),
    ).toBe(false);
  });

  it('keeps only the texts typed, each on top of the earlier ones', () => {
    let edits = withEdit({}, 'fr', 'name', 'b2c', 'Dé à jouer');
    edits = withEdit(edits, 'fr', 'name', 'edu', 'Dé (écoles)');
    edits = withEdit(edits, 'en', 'longDescription', 'b2b', '<p>Die</p>');
    expect(edits).toEqual({
      fr: { name: { b2c: 'Dé à jouer', edu: 'Dé (écoles)' } },
      en: { longDescription: { b2b: '<p>Die</p>' } },
    });
    expect(changedLocales(saved, edits)).toEqual(['fr', 'en']);
    expect(withEdits(saved.fr, edits.fr).name).toEqual({
      b2c: 'Dé à jouer',
      b2b: '',
      edu: 'Dé (écoles)',
    });
  });

  it('counts a text typed back to what is saved as unchanged', () => {
    const edits = withEdit({}, 'fr', 'name', 'b2c', 'Dé');
    expect(changedLocales(saved, edits)).toEqual([]);
    expect(pendingEdits(saved.fr, edits.fr)).toEqual({});
  });

  it('leaves texts saved elsewhere meanwhile alone', () => {
    // Typed here: the B2C title. Saved by someone else since: the B2B one.
    const pending = pendingEdits(saved.fr, { name: { b2c: 'Dé à jouer' } });
    const fresh = { ...saved.fr, name: { ...saved.fr.name, b2b: 'Dé pro' } };
    expect(withEdits(fresh, pending).name).toEqual({
      b2c: 'Dé à jouer',
      b2b: 'Dé pro',
      edu: '',
    });
  });

  it('keeps what was typed while a save ran', () => {
    const sent = { name: { b2c: 'Dé à jouer' } };
    expect(editsSince(sent, sent)).toEqual({});
    expect(
      editsSince(
        { name: { b2c: 'Dé à jouer !', edu: 'Dé' }, shortDescription: {} },
        sent,
      ),
    ).toEqual({ name: { b2c: 'Dé à jouer !', edu: 'Dé' } });
  });

  it('finds the texts the API would refuse', () => {
    expect(fieldErrors(saved.fr)).toEqual({
      name: {},
      shortDescription: {},
      longDescription: {},
    });
    const errors = fieldErrors({
      ...empty,
      name: { ...none, edu: 'x'.repeat(201) },
      shortDescription: { ...none, b2c: `<p>${'x'.repeat(1001)}</p>` },
    });
    expect(errors.name).toEqual({ edu: 'Up to 200 characters' });
    expect(errors.shortDescription.b2c).toBe('Up to 1000 characters');
    expect(errors.longDescription).toEqual({});
  });
});
