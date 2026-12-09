import { useState } from 'react';
import { Archive, ArchiveRestore } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveErrorMessage } from '@/components/forms/save-error';

/**
 * Archives (after asking) or restores a shop or product. Archiving hides it
 * and keeps its data; restoring can fail if its domain or SKU was taken.
 */
export function ArchiveButton({
  archived,
  what,
  onChange,
  size,
}: {
  archived: boolean;
  /** e.g. "the shop “Home Shop”", for the confirmation question. */
  what: string;
  onChange: (archive: boolean) => Promise<unknown>;
  size?: 'sm' | 'default';
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function toggle() {
    if (
      !archived &&
      !window.confirm(
        `Archive ${what}? It is hidden from the lists and the storefront until you restore it.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await onChange(!archived);
    } catch (caught) {
      setError(saveErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size={size}
        disabled={busy}
        onClick={() => void toggle()}
      >
        {archived ? <ArchiveRestore /> : <Archive />}
        {archived ? 'Restore' : 'Archive'}
      </Button>
      {error && (
        <p
          role="alert"
          className="max-w-xs text-right text-xs text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
