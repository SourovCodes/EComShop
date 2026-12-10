import { ApiError } from '@/lib/api';

/** What to say above a form whose save failed for a reason with no field. */
export function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.status === 0 || error.status >= 500
      ? `${error.message} Your changes are still here: try again.`
      : error.message;
  }
  return 'Could not save. Try again.';
}

/** The server said a unique value (domain, SKU) is taken. */
export function isConflict(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409;
}

/** The server's reason, for an action that keeps nothing to try again with. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong.';
}
