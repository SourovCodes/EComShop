import { adminsOnly } from '@/lib/access';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import type { Manufacturer } from '@ecomshop/shared';
import { CloudDownloadIcon, ImageIcon, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { PageHeader } from '@/components/layout/page-header';
import { KontorManufacturersPreview } from '@/components/manufacturers/kontor-manufacturers-preview';
import { ManufacturerPictureForm } from '@/components/manufacturers/manufacturer-picture-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCount, formatQuantity } from '@/lib/format';
import { manufacturersQuery } from '@/lib/manufacturers';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/manufacturers')({
  beforeLoad: adminsOnly,
  loader: () => queryClient.ensureQueryData(manufacturersQuery()),
  staticData: { crumb: 'Manufacturers' },
  component: ManufacturersPage,
});

/**
 * Manufacturers, imported from Kontor (the CRM): listed here, synced with
 * Fetch from Kontor (preview, then Sync). Only their pictures are set here.
 */
function ManufacturersPage() {
  const { data: manufacturers } = useSuspenseQuery(manufacturersQuery());
  const [kontorOpen, setKontorOpen] = useState(false);
  // The one whose picture panel is open (its id, so it follows refetches).
  const [pictureId, setPictureId] = useState<string>();
  const editing = manufacturers.find((each) => each.id === pictureId);
  // A picked or removed picture not saved yet, for closing or leaving.
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  // Gone (deleted by a sync): nothing left to save.
  useEffect(() => {
    if (!editing) dirty.current = false;
  }, [editing]);
  useLeaveGuard(() => dirty.current);

  function closePicture() {
    if (
      dirty.current &&
      !window.confirm('You have an unsaved picture. Close without saving?')
    ) {
      return;
    }
    dirty.current = false;
    setPictureId(undefined);
  }
  const [q, setQ] = useState('');
  const needle = q.trim().toLocaleLowerCase('de-CH');
  const shown = needle
    ? manufacturers.filter(
        (each) =>
          each.name.toLocaleLowerCase('de-CH').includes(needle) ||
          each.kontorId.toLowerCase() === needle,
      )
    : manufacturers;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manufacturers"
        description={`${formatQuantity(manufacturers.length, 'manufacturer', 'manufacturers')}, from Kontor. They’re added, renamed and removed only by syncing from Kontor; click one to give it a picture. Pick a product’s manufacturer in the product.`}
        actions={
          <Button variant="outline" onClick={() => setKontorOpen(true)}>
            <CloudDownloadIcon />
            Fetch from Kontor
          </Button>
        }
      />

      {manufacturers.length === 0 ? (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No manufacturers yet. Use Fetch from Kontor to import them.
        </p>
      ) : (
        <>
          <label className="flex h-9 max-w-md items-center gap-2 rounded-lg border bg-background px-2.5 focus-within:ring-3 focus-within:ring-ring/50">
            <Search
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <input
              type="search"
              placeholder="Search by name or Kontor ID"
              aria-label="Search manufacturers"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">
                    <span className="sr-only">Picture</span>
                  </TableHead>
                  <TableHead>Manufacturer</TableHead>
                  <TableHead>Kontor ID</TableHead>
                  <TableHead className="text-right">Products</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((each) => (
                  <TableRow key={each.id}>
                    <TableCell>
                      <ManufacturerThumbnail manufacturer={each} />
                    </TableCell>
                    <TableCell className="font-medium">
                      <button
                        type="button"
                        onClick={() => setPictureId(each.id)}
                        className="text-left underline-offset-3 hover:underline"
                        title="Set its picture"
                      >
                        {each.name}
                      </button>
                      {!each.inKontor && (
                        <Badge
                          variant="outline"
                          className="ml-2"
                          title={keptReason(each)}
                        >
                          Not in Kontor
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {each.kontorId}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {each.productCount > 0 ? (
                        <Link
                          to="/products"
                          search={{ manufacturer: each.id }}
                          className="underline-offset-3 hover:underline"
                        >
                          {formatCount(each.productCount)}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {shown.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="h-24 text-center text-muted-foreground"
                    >
                      No manufacturer matches.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Sheet open={kontorOpen} onOpenChange={setKontorOpen}>
        <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Manufacturers in Kontor</SheetTitle>
            <SheetDescription>
              What syncing from Kontor would change. Nothing changes until you
              press Sync.
            </SheetDescription>
          </SheetHeader>
          {kontorOpen && <KontorManufacturersPreview />}
        </SheetContent>
      </Sheet>

      <Sheet
        open={editing !== undefined}
        onOpenChange={(open) => !open && closePicture()}
      >
        <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{editing?.name}</SheetTitle>
            <SheetDescription>
              Its picture, such as its logo. Name and products come from Kontor.
            </SheetDescription>
          </SheetHeader>
          {editing && (
            <ManufacturerPictureForm
              key={editing.id}
              manufacturer={editing}
              onDirtyChange={setDirty}
              onDone={() => setPictureId(undefined)}
              onCancel={closePicture}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Why a manufacturer Kontor no longer has is still here. */
function keptReason(manufacturer: Manufacturer): string {
  const why =
    manufacturer.productCount > 0 && manufacturer.image
      ? 'products have it and it has a picture'
      : manufacturer.productCount > 0
        ? 'products have it'
        : manufacturer.image
          ? 'it has a picture'
          : // Products or a picture it had when the sync kept it.
            'it was in use when it was synced';
  return `Kontor no longer has it; kept because ${why}`;
}

/** Its picture's thumbnail, or a placeholder. */
function ManufacturerThumbnail({
  manufacturer,
}: {
  manufacturer: Manufacturer;
}) {
  return (
    <div className="flex size-9 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground">
      {manufacturer.image ? (
        <img
          src={manufacturer.image.thumbnailUrl}
          alt=""
          className="size-full object-contain"
        />
      ) : (
        <ImageIcon aria-hidden className="size-4" />
      )}
    </div>
  );
}
