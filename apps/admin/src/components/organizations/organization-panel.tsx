import type {
  Address,
  OrganizationDetail,
  OrganizationStatus,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import {
  PERMISSION_LABELS,
  STATUS_ACTIONS,
  STATUS_LABELS,
  organizationQuery,
  setOrganizationStatus,
} from '@/lib/organizations';

export function StatusBadge({ status }: { status: OrganizationStatus }) {
  return (
    <Badge
      variant={
        status === 'pending'
          ? 'default'
          : status === 'active'
            ? 'secondary'
            : status === 'rejected'
              ? 'destructive'
              : 'outline'
      }
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}

function AddressLines({ address }: { address: Address }) {
  const name = `${address.firstName} ${address.lastName}`.trim();
  return (
    <address className="text-sm not-italic">
      {address.company && <div>{address.company}</div>}
      <div>{name}</div>
      <div>{address.street}</div>
      {address.street2 && <div>{address.street2}</div>}
      <div>
        {address.country}-{address.postcode} {address.city}
      </div>
      {address.phone && <div>{address.phone}</div>}
    </address>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

/** One organization in the side panel: what it is, and the shop's decision. */
export function OrganizationPanel({
  shopId,
  id,
}: {
  shopId: string;
  id: string;
}) {
  const { data, error, isPending } = useQuery(organizationQuery(shopId, id));
  const [saving, setSaving] = useState(false);

  if (isPending) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (error) {
    return (
      <SheetHeader>
        <SheetTitle>Couldn’t load the organization</SheetTitle>
        <SheetDescription>{errorMessage(error)}</SheetDescription>
      </SheetHeader>
    );
  }

  async function decide(action: (typeof STATUS_ACTIONS)['pending'][number]) {
    if (action.confirm && !window.confirm(action.confirm)) return;
    setSaving(true);
    try {
      await setOrganizationStatus(shopId, id, action.to);
      toast.success(`${data?.name}: ${STATUS_LABELS[action.to]}`);
    } catch (error_) {
      toast.error(errorMessage(error_));
    } finally {
      setSaving(false);
    }
  }

  return <Detail organization={data} saving={saving} onDecide={decide} />;
}

function Detail({
  organization,
  saving,
  onDecide,
}: {
  organization: OrganizationDetail;
  saving: boolean;
  onDecide: (action: (typeof STATUS_ACTIONS)['pending'][number]) => void;
}) {
  const roleDefault = (role: 'admin' | 'member') =>
    role === 'admin' ? 'Admin' : 'Member';
  return (
    <>
      <SheetHeader>
        <SheetTitle>{organization.name}</SheetTitle>
        <SheetDescription>
          Registered {formatDateTime(organization.createdAt)}
          {organization.taxId && ` · Tax number ${organization.taxId}`}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-6">
        <div className="space-y-3 rounded-lg border p-3">
          <StatusBadge status={organization.status} />
          {organization.status === 'pending' && (
            <p className="text-sm text-muted-foreground">
              Its members can sign in, but not order until you approve it.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {STATUS_ACTIONS[organization.status].map((action, index) => (
              <Button
                key={action.to}
                variant={index === 0 ? 'default' : 'outline'}
                disabled={saving}
                onClick={() => onDecide(action)}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </div>

        <Section title="Billing address">
          <AddressLines address={organization.billing} />
          <a
            className="text-sm underline underline-offset-3"
            href={`mailto:${organization.billing.email}`}
          >
            {organization.billing.email}
          </a>
        </Section>

        <Section title={`Members (${organization.members.length})`}>
          <ul className="divide-y rounded-lg border">
            {organization.members.map((member) => {
              const extra = Object.entries(member.overrides)
                .map(
                  ([permission, on]) =>
                    `${on ? 'also' : 'not'}: ${PERMISSION_LABELS[permission as keyof typeof PERMISSION_LABELS]}`,
                )
                .join(', ');
              return (
                <li key={member.id} className="space-y-0.5 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {member.customer.firstName} {member.customer.lastName}
                    </span>
                    <Badge variant="outline">{roleDefault(member.role)}</Badge>
                    {!member.active && (
                      <Badge variant="destructive">Inactive</Badge>
                    )}
                  </div>
                  <div className="text-muted-foreground">
                    {member.customer.email}
                  </div>
                  {extra && (
                    <div className="text-xs text-muted-foreground">{extra}</div>
                  )}
                  {member.locationIds && (
                    <div className="text-xs text-muted-foreground">
                      Limited to{' '}
                      {member.locationIds.length === 0
                        ? 'no delivery address'
                        : organization.locations
                            .filter((location) =>
                              member.locationIds?.includes(location.id),
                            )
                            .map((location) => location.name)
                            .join(', ')}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section
          title={`Delivery addresses (${organization.locations.length})`}
        >
          {organization.locations.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {organization.locations.map((location) => (
                <li key={location.id} className="space-y-1 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {location.name}
                    {location.isDefault && (
                      <Badge variant="secondary">Default</Badge>
                    )}
                  </div>
                  <AddressLines address={location} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        {organization.invitations.length > 0 && (
          <Section
            title={`Open invitations (${organization.invitations.length})`}
          >
            <ul className="divide-y rounded-lg border">
              {organization.invitations.map((invitation) => (
                <li key={invitation.id} className="p-3 text-sm">
                  {invitation.email}{' '}
                  <span className="text-muted-foreground">
                    · {roleDefault(invitation.role)} ·{' '}
                    {invitation.expired
                      ? 'expired'
                      : `until ${formatDateTime(invitation.expiresAt)}`}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}
