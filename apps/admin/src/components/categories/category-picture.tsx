import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_SVG_MAX_BYTES,
  PRODUCT_IMAGE_UPLOAD_TYPES,
  type CategoryImage,
} from '@ecomshop/shared';
import { ImageIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';

/** What Save does to the picture. */
export type PictureChange =
  | { kind: 'keep' }
  /** `preview`: the file as a data URL, filled in once it has been read. */
  | { kind: 'new'; file: File; preview?: string }
  | { kind: 'remove' };

const MAX_MB = PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024);

/**
 * A category's (or manufacturer's) picture in its panel: pick or drop one
 * file, or remove it. Nothing is sent until the panel's Save (`progress`
 * while it uploads).
 */
export function CategoryPicture({
  inputId = 'category-picture',
  label = 'Picture',
  current,
  change,
  onChange,
  progress,
  disabled,
}: {
  /** The file input's id, unique on the page. */
  inputId?: string;
  label?: string;
  current: CategoryImage | null;
  change: PictureChange;
  onChange: (change: PictureChange) => void;
  progress: number | null;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState<string>();
  const [dragOver, setDragOver] = useState(false);
  // The file picked last: a slower read of an earlier one doesn't win.
  const latest = useRef<File>(undefined);
  const shown =
    change.kind === 'new'
      ? change.preview
      : change.kind === 'remove'
        ? undefined
        : current?.thumbnailUrl;
  const hasPicture =
    change.kind === 'new' || (change.kind === 'keep' && current);

  /** Any other action clears a refused file's message. */
  function set(next: PictureChange) {
    setRefused(undefined);
    onChange(next);
  }

  function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const why = refusal(file);
    setRefused(why);
    if (why) return;
    // It counts at once (Save sends it even before the preview is ready).
    latest.current = file;
    onChange({ kind: 'new', file });
    const reader = new FileReader();
    reader.onload = () => {
      if (latest.current === file) {
        onChange({ kind: 'new', file, preview: String(reader.result) });
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <Field data-invalid={refused !== undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <div className="flex items-start gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            pick(event.dataTransfer.files);
          }}
          aria-label={hasPicture ? 'Replace the picture' : 'Choose a picture'}
          className={cn(
            'flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40 text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            dragOver && 'border-primary bg-muted',
          )}
        >
          {shown ? (
            <img src={shown} alt="" className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-6" />
          )}
        </button>
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => input.current?.click()}
            >
              {hasPicture ? 'Replace' : 'Choose picture'}
            </Button>
            {hasPicture && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() =>
                  set(current ? { kind: 'remove' } : { kind: 'keep' })
                }
              >
                Remove
              </Button>
            )}
            {change.kind !== 'keep' && current && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => set({ kind: 'keep' })}
              >
                Undo
              </Button>
            )}
          </div>
          <FieldDescription>
            {change.kind === 'new'
              ? `${change.file.name}, ${formatBytes(change.file.size)}: uploaded when you save.`
              : change.kind === 'remove'
                ? 'Removed when you save.'
                : `JPEG, PNG, WebP or SVG, up to ${MAX_MB} MB. Click or drop a file.`}
          </FieldDescription>
          {progress !== null && (
            <progress
              value={progress}
              max={1}
              aria-label="Uploading the picture"
              className="h-1.5 w-40 accent-primary"
            />
          )}
        </div>
      </div>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={PRODUCT_IMAGE_UPLOAD_TYPES.join(',')}
        hidden
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = '';
        }}
      />
      <FieldError errors={refused ? [{ message: refused }] : []} />
    </Field>
  );
}

/** Why a file can't be used, checked before it is sent. */
function refusal(file: File): string | undefined {
  // An empty type means the browser doesn't know it: the server decides.
  if (
    file.type &&
    !(PRODUCT_IMAGE_UPLOAD_TYPES as readonly string[]).includes(file.type)
  ) {
    return 'Not a JPEG, PNG, WebP or SVG image';
  }
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
    return `Larger than ${MAX_MB} MB (${formatBytes(file.size)})`;
  }
  if (
    file.type === 'image/svg+xml' &&
    file.size > PRODUCT_IMAGE_SVG_MAX_BYTES
  ) {
    return `SVG larger than ${PRODUCT_IMAGE_SVG_MAX_BYTES / 1024 / 1024} MB (${formatBytes(file.size)})`;
  }
  return undefined;
}
