/**
 * The PostgreSQL error code of a failed query, if it has one. Drizzle wraps
 * pg's error, so the code is on the error itself or on its cause.
 */
export function pgErrorCode(error: unknown): string | undefined {
  for (let current = error; current instanceof Object;) {
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === 'string') return code;
    current = cause;
  }
  return undefined;
}

/** The constraint or index a failed query broke, if PostgreSQL named one. */
export function pgConstraint(error: unknown): string | undefined {
  for (let current = error; current instanceof Object;) {
    const { constraint, cause } = current as {
      constraint?: unknown;
      cause?: unknown;
    };
    if (typeof constraint === 'string') return constraint;
    current = cause;
  }
  return undefined;
}

/** A unique index refused the row (e.g. a domain or SKU already in use). */
export const UNIQUE_VIOLATION = '23505';
/** A foreign key points at no row (e.g. an unknown shop id). */
export const FOREIGN_KEY_VIOLATION = '23503';
/** A value PostgreSQL can't read as its column type (e.g. a malformed uuid). */
export const INVALID_TEXT_REPRESENTATION = '22P02';
