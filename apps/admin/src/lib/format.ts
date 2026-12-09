const chf = new Intl.NumberFormat('de-CH', {
  style: 'currency',
  currency: 'CHF',
});

/** Formats an amount in rappen (1 CHF = 100) as e.g. "CHF 12.90". */
export function formatChf(rappen: number): string {
  return chf.format(rappen / 100);
}

const count = new Intl.NumberFormat('de-CH');

/**
 * Formats a whole number with Swiss grouping: "1'200" or "1’200",
 * depending on the browser's locale data.
 */
export function formatCount(value: number): string {
  return count.format(value);
}
