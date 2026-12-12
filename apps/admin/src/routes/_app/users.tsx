import { adminDisplayName } from '@ecomshop/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { UserForm } from '@/components/users/user-form';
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
import { ROLE_LABELS, adminsOnly } from '@/lib/access';
import { adminUsersQuery } from '@/lib/admin-users';
import { shopChoicesQuery } from '@/lib/categories';
import { formatDateTime, formatQuantity } from '@/lib/format';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/users')({
  beforeLoad: adminsOnly,
  loader: () =>
    Promise.all([
      queryClient.ensureQueryData(adminUsersQuery()),
      queryClient.ensureQueryData(shopChoicesQuery()),
    ]),
  staticData: { crumb: 'Users' },
  component: UsersPage,
});

type Panel = { kind: 'new' } | { kind: 'edit'; id: string };

/** Who can sign in to the admin: admins, and shop managers with their shops. */
function UsersPage() {
  const { data: users } = useSuspenseQuery(adminUsersQuery());
  const { data: shopPage } = useSuspenseQuery(shopChoicesQuery());
  const shops = shopPage.items;
  const shopName = new Map(
    shops.map((shop) => [shop.id.toLowerCase(), shop.name]),
  );
  const [panel, setPanel] = useState<Panel | null>(null);
  const dirty = useRef(false);
  const editing =
    panel?.kind === 'edit'
      ? users.find((user) => user.id === panel.id)
      : undefined;

  function close() {
    if (
      dirty.current &&
      !window.confirm('You have unsaved changes. Close without saving?')
    ) {
      return;
    }
    dirty.current = false;
    setPanel(null);
  }
  const onDirtyChange = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description={`${formatQuantity(users.length, 'person', 'people')} can sign in. Admins can do everything; shop managers only work on their shops.`}
        actions={
          <Button onClick={() => setPanel({ kind: 'new' })}>
            <Plus />
            Add user
          </Button>
        }
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Shops</TableHead>
              <TableHead>Added</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow
                key={user.id}
                className="cursor-pointer"
                onClick={() => setPanel({ kind: 'edit', id: user.id })}
              >
                <TableCell className="font-medium">
                  <button
                    type="button"
                    className="text-left underline-offset-3 hover:underline"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPanel({ kind: 'edit', id: user.id });
                    }}
                  >
                    {user.name || user.email}
                  </button>
                  {user.you && (
                    <Badge variant="secondary" className="ml-2">
                      You
                    </Badge>
                  )}
                  {user.name && (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {user.email}
                    </span>
                  )}
                </TableCell>
                <TableCell>{ROLE_LABELS[user.role]}</TableCell>
                <TableCell className="max-w-md text-sm">
                  {user.role === 'admin' ? (
                    <span className="text-muted-foreground">All</span>
                  ) : user.shopIds.length === 0 ? (
                    // E.g. after their shops were removed: they see nothing
                    // until given one.
                    <Badge
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    >
                      No shops: sees nothing yet
                    </Badge>
                  ) : (
                    user.shopIds
                      .map(
                        (id) =>
                          shopName.get(id.toLowerCase()) ?? 'Unknown shop',
                      )
                      .toSorted((a, b) => a.localeCompare(b, 'de-CH'))
                      .join(', ')
                  )}
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                  {formatDateTime(user.createdAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Sheet
        open={panel !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        <SheetContent className="overflow-y-auto">
          {panel?.kind === 'edit' && !editing && (
            <>
              <SheetHeader>
                <SheetTitle>User removed</SheetTitle>
                <SheetDescription>
                  Someone else removed this user meanwhile.
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    dirty.current = false;
                    setPanel(null);
                  }}
                >
                  Close
                </Button>
              </div>
            </>
          )}
          {panel && (panel.kind === 'new' || editing) && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {editing ? adminDisplayName(editing) : 'Add user'}
                </SheetTitle>
                <SheetDescription>
                  {editing
                    ? `${editing.name ? `${editing.email} · ` : ''}${
                        editing.you
                          ? 'This is you.'
                          : `Added ${formatDateTime(editing.createdAt)}`
                      }`
                    : 'They sign in with this email and the password you set.'}
                </SheetDescription>
              </SheetHeader>
              <UserForm
                key={panel.kind === 'edit' ? panel.id : 'new'}
                user={editing}
                shops={shops}
                onDirtyChange={onDirtyChange}
                onCancel={close}
                onDone={() => {
                  dirty.current = false;
                  setPanel(null);
                }}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
