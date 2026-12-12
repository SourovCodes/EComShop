import type { Manufacturer } from '@ecomshop/shared';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CategoryPicture,
  type PictureChange,
} from '@/components/categories/category-picture';
import { FormError } from '@/components/forms/form-error';
import { errorMessage } from '@/components/forms/save-error';
import { Button } from '@/components/ui/button';
import {
  refreshManufacturers,
  removeManufacturerImage,
  uploadManufacturerImage,
} from '@/lib/manufacturers';

/**
 * A manufacturer's picture (its logo) in a panel: pick, replace or remove
 * it; Save sends it. The rest of a manufacturer comes from Kontor.
 */
export function ManufacturerPictureForm({
  manufacturer,
  onDirtyChange,
  onDone,
  onCancel,
}: {
  manufacturer: Manufacturer;
  /** Whether a picked or removed picture waits for Save. */
  onDirtyChange: (dirty: boolean) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [picture, setPicture] = useState<PictureChange>({ kind: 'keep' });
  const dirty = picture.kind !== 'keep';
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  // The upload under way, stopped if the panel closes.
  const upload = useRef<AbortController>(undefined);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      upload.current?.abort();
    };
  }, []);

  async function save() {
    if (picture.kind === 'keep') return onDone();
    setSaving(true);
    setError(undefined);
    try {
      if (picture.kind === 'new') {
        setProgress(0);
        upload.current = new AbortController();
        await uploadManufacturerImage(
          manufacturer.id,
          picture.file,
          setProgress,
          upload.current.signal,
        );
      } else {
        await removeManufacturerImage(manufacturer.id);
      }
      await refreshManufacturers();
      toast.success(
        picture.kind === 'new' ? 'Picture saved' : 'Picture removed',
      );
      if (!closed.current) {
        onDirtyChange(false);
        onDone();
      }
    } catch (failure) {
      void refreshManufacturers();
      if (closed.current) return; // stopped by closing
      setError(
        `The picture could not be ${picture.kind === 'new' ? 'uploaded' : 'removed'}. ${errorMessage(failure)}`,
      );
    } finally {
      upload.current = undefined;
      if (!closed.current) {
        setProgress(null);
        setSaving(false);
      }
    }
  }

  return (
    <form
      className="space-y-6 px-4 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <CategoryPicture
        inputId="manufacturer-picture"
        label="Picture (logo)"
        current={manufacturer.image}
        change={picture}
        onChange={setPicture}
        progress={progress}
        disabled={saving}
      />
      <div className="space-y-2">
        <FormError error={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={saving || picture.kind === 'keep'}>
            {saving ? 'Saving…' : 'Save picture'}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}
