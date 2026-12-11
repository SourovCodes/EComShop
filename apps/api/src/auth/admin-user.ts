import type { Admin } from '@ecomshop/shared';
import { sql } from 'drizzle-orm';
import { adminUsers, type AdminUserRow } from '../db/schema.js';

/**
 * A user's shops, as a column of a query on `admin_users`: their shop ids,
 * sorted, or null without any.
 */
export const userShopIds = sql<string[] | null>`(
  select array_agg(link.shop_id::text order by link.shop_id)
  from admin_user_shops link
  where link.user_id = ${adminUsers.id}
)`;

/** A user as the API answers it: an admin has no shops of their own. */
export function toAdmin(
  row: Pick<AdminUserRow, 'id' | 'email' | 'name' | 'role'>,
  shopIds: string[] | null,
): Admin {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    shopIds: row.role === 'admin' ? [] : (shopIds ?? []),
  };
}
