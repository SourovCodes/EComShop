import { z } from 'zod';
import { MAX_RAPPEN } from './constants.js';

/**
 * An amount in rappen (1 CHF = 100 rappen), stored as a whole number so
 * sums never pick up floating-point rounding errors.
 */
export const rappenSchema = z
  .number()
  .int('Must be a whole number of rappen')
  .nonnegative('Can’t be negative')
  .max(MAX_RAPPEN, 'Too large');
