/**
 * A save error for the whole form, shown next to its buttons. (A validator
 * returns it as `{ form, fields: {} }`: TanStack Form only reads `form`
 * when `fields` is there too.)
 */
export function FormError({ error }: { error: unknown }) {
  if (typeof error !== 'string' || !error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );
}
