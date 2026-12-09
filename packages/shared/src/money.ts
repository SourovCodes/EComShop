import { z } from 'zod';
import { MAX_RAPPEN } from './constants.js';

/**
 * An amount in rappen (1 CHF = 100 rappen), stored as a whole number so
 * sums never pick up floating-point rounding errors.
 */
export const rappenSchema = z
  .number({ error: 'Enter an amount like 12.90' })
  .int('Must be a whole number of rappen')
  .nonnegative('Can’t be negative')
  .max(MAX_RAPPEN, 'Too large');

/**
 * Reads a CHF amount typed by a person and returns it in rappen, or null if
 * it isn't one. Accepts "12.90", "12,90", "12", "1'200.50", "1’200" and an
 * optional "CHF" prefix; at most two decimals.
 */
export function parseChf(text: string): number | null {
  const cleaned = text
    .replace(/^\s*CHF/i, '')
    .replace(/[\s'’]/g, '')
    .replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [francs, cents = ''] = cleaned.split('.');
  return Number(francs) * 100 + Number(cents.padEnd(2, '0'));
}
