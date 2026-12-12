import { adminsOnly } from '@/lib/access';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { CloudDownloadIcon, Search } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { KontorManufacturersPreview } from '@/components/manufacturers/kontor-manufacturers-preview';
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
 * Fetch from Kontor (preview, then Sync), never edited.
 */
function ManufacturersPage() {
  const { data: manufacturers } = useSuspenseQuery(manufacturersQuery());
  const [kontorOpen, setKontorOpen] = useState(false);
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
        description={`${formatQuantity(manufacturers.length, 'manufacturer', 'manufacturers')}, from Kontor. They’re added, renamed and removed only by syncing from Kontor; pick a product’s manufacturer in the product.`}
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
                  <TableHead>Manufacturer</TableHead>
                  <TableHead>Kontor ID</TableHead>
                  <TableHead className="text-right">Products</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((each) => (
                  <TableRow key={each.id}>
                    <TableCell className="font-medium">
                      {each.name}
                      {!each.inKontor && (
                        <Badge
                          variant="outline"
                          className="ml-2"
                          title="Kontor no longer has it; kept because products have it"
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
                      colSpan={3}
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
    </div>
  );
}
