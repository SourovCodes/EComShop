import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  PRODUCT_IMAGE_ALT_MAX,
  PRODUCT_IMAGE_MAX,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_SVG_MAX_BYTES,
  PRODUCT_IMAGE_UPLOAD_TYPES,
  type ProductImage,
} from '@ecomshop/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
  GripVerticalIcon,
  ImagePlusIcon,
  LoaderCircleIcon,
  XIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { formatBytes } from '@/lib/format';
import {
  productImagesQuery,
  removeProductImage,
  reorderProductImages,
  setProductImageAlt,
  uploadProductImage,
} from '@/lib/product-images';
import { cn } from '@/lib/utils';

/** A file being sent, or one that was refused. */
type Upload = {
  key: string;
  name: string;
  preview: string;
  /** 0 to 1; null while it waits for the ones before it. */
  progress: number | null;
  error?: string;
};

const TYPE_NAMES: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};
const MAX_MB = PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024);

/**
 * A product's images, apart from the product form: every change (upload,
 * order, alt text, removal) saves at once. The first image is the main one.
 */
export function ProductImages({ productId }: { productId: string }) {
  const { data: images } = useSuspenseQuery(productImagesQuery(productId));
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [droppingFiles, setDroppingFiles] = useState(false);
  const [reordering, setReordering] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Files go one after another, in the order they were picked.
  const queue = useRef(Promise.resolve());
  const previews = useRef(new Set<string>());
  // Leaving the page stops the uploads still to go (and the one in flight).
  const stop = useRef<AbortController>(null);

  useEffect(() => {
    const controller = new AbortController();
    stop.current = controller;
    const urls = previews.current;
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const sending = uploads.filter((upload) => !upload.error).length;
  const room = PRODUCT_IMAGE_MAX - images.length - sending;
  // The order is sent as a full list of ids, so it waits while images are
  // still arriving, and while the last change of order is being saved.
  const orderLocked = sending > 0 || reordering;
  const sendingNow = useRef(0);
  useEffect(() => {
    sendingNow.current = sending;
  }, [sending]);
  useLeaveGuard(
    () => sendingNow.current > 0,
    'Images are still uploading. Leave and stop the rest?',
  );

  const update = (key: string, change: Partial<Upload>) =>
    setUploads((list) =>
      list.map((upload) =>
        upload.key === key ? { ...upload, ...change } : upload,
      ),
    );
  const dismiss = (key: string) =>
    setUploads((list) =>
      list.filter((upload) => {
        if (upload.key !== key) return true;
        URL.revokeObjectURL(upload.preview);
        previews.current.delete(upload.preview);
        return false;
      }),
    );

  function addFiles(files: FileList | File[]) {
    let left = room;
    const added = [...files].map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      const upload: Upload = {
        key: crypto.randomUUID(),
        name: file.name,
        preview,
        progress: null,
        error: refusal(file, left),
      };
      if (!upload.error) {
        left -= 1;
        queue.current = queue.current.then(() => send(upload.key, file));
      }
      return upload;
    });
    setUploads((list) => [...list, ...added]);
  }

  async function send(key: string, file: File) {
    const signal = stop.current?.signal;
    if (signal?.aborted) return;
    update(key, { progress: 0 });
    try {
      await uploadProductImage(
        productId,
        file,
        (progress) => update(key, { progress }),
        signal,
      );
      dismiss(key);
    } catch (error) {
      if (signal?.aborted) return;
      update(key, { progress: null, error: errorMessage(error) });
    }
  }

  const sensors = useSensors(
    // A click (no movement) opens the image; a drag moves it. On touch
    // screens a drag starts after a short press, so a swipe still scrolls.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function move(ids: string[]) {
    if (orderLocked) return;
    setReordering(true);
    reorderProductImages(productId, ids)
      .catch((error: unknown) =>
        toast.error(
          `Could not change the order, so it is as before. ${errorMessage(error)}`,
        ),
      )
      .finally(() => setReordering(false));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = images.map((image) => image.id);
    move(
      arrayMove(
        ids,
        ids.indexOf(String(active.id)),
        ids.indexOf(String(over.id)),
      ),
    );
  }

  const openIndex = images.findIndex((image) => image.id === openId);
  const open = openIndex >= 0 ? images[openIndex] : undefined;
  const hasFiles = (event: React.DragEvent) =>
    event.dataTransfer.types.includes('Files');

  return (
    <Card>
      <CardHeader>
        <CardTitle>Images</CardTitle>
        <CardDescription>
          {images.length} of {PRODUCT_IMAGE_MAX}. The first is the main image;
          drag to change the order
          {sending > 0 && ' (once the uploads are done)'}. JPEG, PNG, WebP or
          SVG, up to {MAX_MB} MB each. Changes save at once.
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            disabled={room <= 0}
            onClick={() => input.current?.click()}
          >
            <ImagePlusIcon />
            Add images
          </Button>
          <input
            ref={input}
            type="file"
            accept={PRODUCT_IMAGE_UPLOAD_TYPES.join(',')}
            multiple
            hidden
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </CardAction>
      </CardHeader>
      <CardContent
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDroppingFiles(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setDroppingFiles(false);
          }
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDroppingFiles(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        {images.length === 0 && uploads.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={cn(
              'flex h-24 w-full items-center justify-center gap-3 rounded-lg border border-dashed text-sm text-muted-foreground hover:bg-muted/50',
              droppingFiles && 'border-primary bg-muted/50',
            )}
          >
            <ImagePlusIcon className="size-5" />
            Drop images here, or click to choose
          </button>
        ) : (
          <div
            className={cn(
              '-m-2 grid grid-cols-3 gap-3 rounded-lg p-2 sm:grid-cols-4',
              droppingFiles && 'bg-muted/50 ring-2 ring-primary',
            )}
          >
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={images.map((image) => image.id)}
                strategy={rectSortingStrategy}
              >
                {images.map((image, index) => (
                  <ImageTile
                    key={image.id}
                    image={image}
                    main={index === 0}
                    locked={orderLocked}
                    onOpen={() => setOpenId(image.id)}
                  />
                ))}
              </SortableContext>
            </DndContext>
            {uploads.map((upload) => (
              <UploadTile
                key={upload.key}
                upload={upload}
                onDismiss={() => dismiss(upload.key)}
              />
            ))}
          </div>
        )}
      </CardContent>

      <Sheet
        open={open !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpenId(null);
        }}
      >
        <SheetContent className="overflow-y-auto">
          {open && (
            <ImageDetails
              key={open.id}
              productId={productId}
              image={open}
              index={openIndex}
              orderLocked={orderLocked}
              onMakeMain={() =>
                move([
                  open.id,
                  ...images.map((i) => i.id).filter((id) => id !== open.id),
                ])
              }
              onRemoved={() => setOpenId(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
}

/** Why a file can't be sent, checked here so it fails before uploading. */
function refusal(file: File, room: number): string | undefined {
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
  if (room <= 0) return `A product can have up to ${PRODUCT_IMAGE_MAX} images`;
  return undefined;
}

function ImageTile({
  image,
  main,
  locked,
  onOpen,
}: {
  image: ProductImage;
  main: boolean;
  locked: boolean;
  onOpen: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: image.id, disabled: locked });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'group relative aspect-square select-none [-webkit-touch-callout:none]',
        isDragging && 'z-10 opacity-80 shadow-lg',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        // Mouse and touch drag from the image or the handle; the keyboard
        // only from the handle (Space), so Enter on the image opens it.
        onMouseDown={(event) => listeners?.onMouseDown?.(event)}
        onTouchStart={(event) => listeners?.onTouchStart?.(event)}
        className="size-full cursor-pointer overflow-hidden rounded-lg border bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`${main ? 'Main image' : 'Image'}${image.alt ? `: ${image.alt}` : ''}. Open details`}
      >
        <img
          src={image.thumbnailUrl}
          alt=""
          draggable={false}
          className="size-full object-contain"
        />
      </button>
      {main && (
        <Badge className="pointer-events-none absolute top-1.5 left-1.5">
          Main
        </Badge>
      )}
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        onKeyDown={(event) => listeners?.onKeyDown?.(event)}
        onMouseDown={(event) => listeners?.onMouseDown?.(event)}
        onTouchStart={(event) => listeners?.onTouchStart?.(event)}
        aria-label="Move image: Space to pick up, arrow keys to move, Space to drop"
        disabled={locked}
        className="absolute top-1.5 right-1.5 flex size-6 cursor-grab disabled:cursor-not-allowed disabled:opacity-40 items-center justify-center rounded-md bg-background/80 text-muted-foreground opacity-70 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <GripVerticalIcon className="size-4" />
      </button>
    </div>
  );
}

function UploadTile({
  upload,
  onDismiss,
}: {
  upload: Upload;
  onDismiss: () => void;
}) {
  return (
    <div
      className={cn(
        'relative aspect-square overflow-hidden rounded-lg border bg-muted',
        upload.error && 'border-destructive',
      )}
    >
      <img
        src={upload.preview}
        alt=""
        className={cn(
          'size-full object-contain',
          upload.error ? 'opacity-20' : 'opacity-50',
        )}
      />
      {upload.error ? (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col p-2 text-xs"
        >
          <span className="truncate font-medium" title={upload.name}>
            {upload.name}
          </span>
          <span className="text-destructive">{upload.error}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute right-1 bottom-1"
            onClick={onDismiss}
            aria-label={`Dismiss ${upload.name}`}
          >
            <XIcon />
          </Button>
        </div>
      ) : (
        <div className="absolute inset-x-2 bottom-2 space-y-1 text-xs">
          <div className="flex items-center gap-1 text-muted-foreground">
            <LoaderCircleIcon className="size-3 animate-spin" />
            {upload.progress === null
              ? 'Waiting'
              : upload.progress < 1
                ? `${Math.round(upload.progress * 100)}%`
                : 'Processing'}
          </div>
          <progress
            className="block h-1 w-full appearance-none overflow-hidden rounded-full bg-background [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-background [&::-webkit-progress-value]:bg-primary"
            aria-label={`Uploading ${upload.name}`}
            max={1}
            value={upload.progress ?? undefined}
          />
        </div>
      )}
    </div>
  );
}

function ImageDetails({
  productId,
  image,
  index,
  orderLocked,
  onMakeMain,
  onRemoved,
}: {
  productId: string;
  image: ProductImage;
  index: number;
  orderLocked: boolean;
  onMakeMain: () => void;
  onRemoved: () => void;
}) {
  const [alt, setAlt] = useState(image.alt);
  const [savingAlt, setSavingAlt] = useState(false);
  const [altError, setAltError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const changed = alt.trim() !== image.alt;

  async function saveAlt() {
    setSavingAlt(true);
    setAltError(undefined);
    try {
      await setProductImageAlt(productId, image.id, alt.trim());
      setAlt(alt.trim());
      toast.success('Alt text saved');
    } catch (error) {
      setAltError(saveErrorMessage(error));
    } finally {
      setSavingAlt(false);
    }
  }

  async function remove() {
    setRemoving(true);
    try {
      await removeProductImage(productId, image.id);
      toast.success('Image removed');
      onRemoved();
    } catch (error) {
      toast.error(`Could not remove the image. ${errorMessage(error)}`);
      setRemoving(false);
      setConfirming(false);
    }
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {index === 0 ? 'Main image' : `Image ${index + 1}`}
        </SheetTitle>
        <SheetDescription>
          {image.width} × {image.height} px · {formatBytes(image.size)} ·{' '}
          {TYPE_NAMES[image.contentType] ?? image.contentType}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-4">
        <a
          href={image.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <img
            src={image.url}
            alt={image.alt}
            className="max-h-80 w-full rounded-lg border bg-muted object-contain"
          />
          <span className="mt-1 block text-xs text-muted-foreground underline">
            Open full size
          </span>
        </a>

        <Field data-invalid={altError !== undefined}>
          <FieldLabel htmlFor="image-alt">Alt text</FieldLabel>
          <Textarea
            id="image-alt"
            rows={3}
            maxLength={PRODUCT_IMAGE_ALT_MAX}
            value={alt}
            onChange={(event) => setAlt(event.target.value)}
            aria-invalid={altError !== undefined}
          />
          <FieldDescription>
            What the image shows, for people who can't see it. Leave empty to
            use the product's title. {alt.length}/{PRODUCT_IMAGE_ALT_MAX}
          </FieldDescription>
          <FieldError>{altError}</FieldError>
          <div>
            <Button
              type="button"
              disabled={!changed || savingAlt}
              onClick={() => void saveAlt()}
            >
              {savingAlt ? 'Saving…' : 'Save alt text'}
            </Button>
          </div>
        </Field>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          {index > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={orderLocked}
              onClick={onMakeMain}
            >
              Make main image
            </Button>
          )}
          {!confirming ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirming(true)}
            >
              Remove image
            </Button>
          ) : (
            <div
              role="alert"
              className="w-full space-y-2 rounded-lg border border-destructive/50 p-3"
            >
              <p>Remove this image? Its files are deleted too.</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={removing}
                  onClick={() => void remove()}
                >
                  {removing ? 'Removing…' : 'Remove'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={removing}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * A Kontor product's images: they come from Kontor with the product (the
 * Kontor sync sets them), so they are only shown here. A tile opens the
 * full image in a new tab.
 */
export function KontorProductImages({
  productId,
  fromKontor = true,
}: {
  productId: string;
  /** False: a shop manager's view of a product made here. */
  fromKontor?: boolean;
}) {
  const { data: images } = useSuspenseQuery(productImagesQuery(productId));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Images</CardTitle>
        <CardDescription>
          {fromKontor
            ? `${
                images.length === 0
                  ? 'None in Kontor.'
                  : `${images.length} from Kontor; the first is the main image.`
              } Change them in Kontor.`
            : images.length === 0
              ? 'None yet.'
              : `${images.length}; the first is the main image. Only an admin can change them.`}
        </CardDescription>
      </CardHeader>
      {images.length > 0 && (
        <CardContent>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {images.map((image, index) => (
              <a
                key={image.id}
                href={image.url}
                target="_blank"
                rel="noreferrer"
                className="relative aspect-square overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                title="Open the full image"
              >
                <img
                  src={image.thumbnailUrl}
                  alt={image.alt}
                  loading="lazy"
                  className="size-full object-contain"
                />
                {index === 0 && (
                  <Badge className="absolute top-1.5 left-1.5">Main</Badge>
                )}
              </a>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
