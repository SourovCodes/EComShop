/** The highest page number a storefront list accepts. */
export const PAGE_MAX = 10_000;

/**
 * A list's `?page=` as a page number: 1 when absent, null (show not found)
 * for anything but a whole number from 1 to PAGE_MAX ("0", "-2", "1.5",
 * "Infinity", "abc", or the parameter given twice).
 */
export function parsePage(value: string | string[] | undefined): number | null {
  if (value === undefined) return 1;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const page = Number(value);
  return page <= PAGE_MAX ? page : null;
}
