// Tested in category-ids.test.ts.

/**
 * The categories to save: `current` (the server's now) with this form's
 * changes, what `edited` adds to or takes from `loaded`, applied.
 */
export function mergeCategoryIds(
  loaded: string[],
  edited: string[],
  current: string[],
): string[] {
  const removed = new Set(loaded.filter((id) => !edited.includes(id)));
  const added = edited.filter((id) => !loaded.includes(id));
  return [...new Set([...current.filter((id) => !removed.has(id)), ...added])];
}
