import { describe, expect, it } from 'vitest';
import { mergeCategoryIds } from './product-categories';

describe('mergeCategoryIds', () => {
  it("applies the form's changes to the server's current list", () => {
    // Loaded a, b; the form took b out and put c in; meanwhile the panel
    // added d.
    expect(mergeCategoryIds(['a', 'b'], ['a', 'c'], ['a', 'b', 'd'])).toEqual([
      'a',
      'd',
      'c',
    ]);
  });

  it('keeps a removal made elsewhere that the form did not touch', () => {
    expect(mergeCategoryIds(['a', 'b'], ['a', 'b'], ['a'])).toEqual(['a']);
  });

  it('lists an id once when both added it', () => {
    expect(mergeCategoryIds([], ['a'], ['a'])).toEqual(['a']);
  });
});
