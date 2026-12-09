import { z } from 'zod';

/** Every price in the system is in Swiss francs. */
export const CURRENCY = 'CHF';

/** Largest amount accepted anywhere: CHF 1,000,000.00. */
export const MAX_RAPPEN = 100_000_000;

/**
 * An amount in rappen (1 CHF = 100 rappen), stored as a whole number so
 * sums never pick up floating-point rounding errors.
 */
export const rappenSchema = z
  .number()
  .int('Must be a whole number of rappen')
  .nonnegative('Can’t be negative')
  .max(MAX_RAPPEN, 'Too large');
