// The people who can sign in to the admin (/admin-users, admins only), and
// your own name and password (/auth/profile, /auth/password).
import type {
  AdminUserCreateData,
  AdminUserListItem,
  AdminUserUpdateData,
  ChangePasswordData,
  ProfileData,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

export const adminUsersQuery = () =>
  queryOptions({
    queryKey: ['admin-users'],
    queryFn: () => api<AdminUserListItem[]>('/admin-users'),
  });

/** Adds someone, or changes them (`id`); refetches the list. */
export async function saveAdminUser(
  input: AdminUserCreateData | AdminUserUpdateData,
  id?: string,
): Promise<void> {
  await api(id ? `/admin-users/${encodeURIComponent(id)}` : '/admin-users', {
    method: id ? 'PUT' : 'POST',
    body: input,
  });
  await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
}

/** Removes someone, which signs them out. */
export async function deleteAdminUser(id: string): Promise<void> {
  await api(`/admin-users/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
}

/** Changes your own password; your other browsers are signed out. */
export async function changePassword(input: ChangePasswordData) {
  await api('/auth/password', { method: 'PUT', body: input });
}

/** Changes your own name (and an admin's email); the users list follows. */
export async function saveProfile(input: ProfileData) {
  await api('/auth/profile', { method: 'PUT', body: input });
  await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
}
