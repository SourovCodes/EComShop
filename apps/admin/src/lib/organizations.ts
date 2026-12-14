// A shop's organizations (the schools and companies that order there):
// /shops/:shopId/organizations, for admins and that shop's managers.
import type {
  OrganizationDetail,
  OrganizationPage,
  OrganizationPermission,
  OrganizationStatus,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

export type StatusFilter = OrganizationStatus | 'all';

const path = (shopId: string) =>
  `/shops/${encodeURIComponent(shopId)}/organizations`;

/** The first 100: waiting ones first, then by name. */
export const organizationsQuery = (
  shopId: string,
  status: StatusFilter,
  q: string,
) =>
  queryOptions({
    queryKey: ['organizations', shopId, 'list', status, q],
    queryFn: () =>
      api<OrganizationPage>(
        `${path(shopId)}?${new URLSearchParams({ status, q, limit: '100' })}`,
      ),
  });

export const organizationQuery = (shopId: string, id: string) =>
  queryOptions({
    queryKey: ['organizations', shopId, 'one', id],
    queryFn: () =>
      api<OrganizationDetail>(`${path(shopId)}/${encodeURIComponent(id)}`),
  });

/** Approves, rejects, suspends or reopens it; its admins may get an email. */
export async function setOrganizationStatus(
  shopId: string,
  id: string,
  status: OrganizationStatus,
): Promise<void> {
  await api(`${path(shopId)}/${encodeURIComponent(id)}/status`, {
    method: 'PUT',
    body: { status },
  });
  await queryClient.invalidateQueries({ queryKey: ['organizations', shopId] });
}

export const STATUS_LABELS: Record<OrganizationStatus, string> = {
  pending: 'Waiting for approval',
  active: 'Active',
  suspended: 'Suspended',
  rejected: 'Rejected',
};

export const PERMISSION_LABELS: Record<OrganizationPermission, string> = {
  manageOrganization: 'Edit the organization',
  manageBilling: 'Edit the billing address',
  manageLocations: 'Edit delivery addresses',
  manageMembers: 'Manage members',
  inviteMembers: 'Invite members',
  viewOrganizationOrders: 'See all orders',
  placeOrders: 'Order',
};

/** What can be done from each status, the main step first. */
export const STATUS_ACTIONS: Record<
  OrganizationStatus,
  { to: OrganizationStatus; label: string; confirm?: string }[]
> = {
  pending: [
    { to: 'active', label: 'Approve' },
    {
      to: 'rejected',
      label: 'Reject',
      confirm: 'Reject this organization? Its admins are told by email.',
    },
  ],
  active: [
    {
      to: 'suspended',
      label: 'Suspend',
      confirm:
        'Suspend this organization? Its members can still sign in, but not order.',
    },
  ],
  suspended: [{ to: 'active', label: 'Reactivate' }],
  rejected: [{ to: 'active', label: 'Approve after all' }],
};
