const chf = new Intl.NumberFormat('de-CH', {
  style: 'currency',
  currency: 'CHF',
});

/** Formats an amount in rappen (1 CHF = 100) as e.g. "CHF 12.90". */
/** A CHF amount, or "Not set" for a price that isn't set (null). */
export function formatChf(rappen: number | null): string {
  return rappen === null ? 'Not set' : chf.format(rappen / 100);
}

const amount = new Intl.NumberFormat('de-CH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * An amount without the currency, for columns headed CHF: "2'405.95";
 * "Not set" for null.
 */
export function formatAmount(rappen: number | null): string {
  return rappen === null ? 'Not set' : amount.format(rappen / 100);
}

const count = new Intl.NumberFormat('de-CH');

/**
 * Formats a whole number with Swiss grouping: "1'200" or "1’200",
 * depending on the browser's locale data.
 */
export function formatCount(value: number): string {
  return count.format(value);
}

/** "1 shop", "3 shops": a count with the noun in singular or plural. */
export function formatQuantity(
  value: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${formatCount(value)} ${value === 1 ? singular : plural}`;
}

const decimal = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 1 });

/** A file size: "820 KB", "4.2 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${decimal.format(bytes / (1024 * 1024))} MB`;
}

const DATE_TIME = new Intl.DateTimeFormat('de-CH', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * A date and time, e.g. "2 Jul 2026, 16:22" (in Swiss style). Takes ISO
 * text; one without a time zone (as Kontor sends) is read as local time.
 */
export function formatDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? String(value) : DATE_TIME.format(date);
}
