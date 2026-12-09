/**
 * The errors to show under a field: none until the person has left the
 * field or tried to submit, so a fresh form isn't covered in red.
 * Schema errors arrive as objects, custom validators return strings.
 */
export function visibleErrors(
  meta: { isBlurred: boolean; errors: unknown[] },
  submitted: boolean,
): { message?: string }[] {
  if (!meta.isBlurred && !submitted) return [];
  return meta.errors.map((error) =>
    typeof error === 'string'
      ? { message: error }
      : (error as { message?: string }),
  );
}
