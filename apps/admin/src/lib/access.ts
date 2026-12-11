// What the signed-in user may do here. The API enforces all of it; these
// only hide what would be refused.
import { type Admin, canManageShop } from '@ecomshop/shared';
import { redirect, useRouteContext } from '@tanstack/react-router';

export { canManageShop };

export const ROLE_LABELS = {
  admin: 'Admin',
  shop_manager: 'Shop manager',
} as const;

export function isAdmin(admin: Admin | null | undefined): boolean {
  return admin?.role === 'admin';
}

/** For a route's `beforeLoad`: shop managers go to the dashboard. */
export function adminsOnly({ context }: { context: { admin: Admin } }) {
  if (!isAdmin(context.admin)) throw redirect({ to: '/' });
}

/** The signed-in user, on any page inside the signed-in layout. */
export function useAdmin(): Admin {
  return useRouteContext({ from: '/_app', select: (context) => context.admin });
}
