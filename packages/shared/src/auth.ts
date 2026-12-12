import { z } from 'zod';

/** The longest password the API hashes (scrypt refuses more than 4 KiB). */
export const MAX_PASSWORD_LENGTH = 1024;
/** The shortest password allowed for a new admin account. */
export const MIN_ADMIN_PASSWORD_LENGTH = 12;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter an email address like name@example.ch' }));

/** What the admin sign-in form sends to `POST /auth/sign-in`. */
export const signInSchema = z.object({
  email: emailSchema,
  // Not trimmed: spaces may be part of a password.
  password: z
    .string()
    .min(1, { error: 'Enter your password' })
    .max(MAX_PASSWORD_LENGTH, { error: 'This password is too long' }),
});
export type SignInInput = z.input<typeof signInSchema>;
export type SignInData = z.output<typeof signInSchema>;

/** A new admin's password: long enough to resist guessing. */
export const newAdminPasswordSchema = z
  .string()
  .min(MIN_ADMIN_PASSWORD_LENGTH, {
    error: `Use at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`,
  })
  .max(MAX_PASSWORD_LENGTH, { error: 'This password is too long' });

/**
 * What someone may do in the admin: an admin everything, a shop manager
 * only their assigned shops' settings and categories (and products read).
 */
export const ADMIN_ROLES = ['admin', 'shop_manager'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** The signed-in user, as `GET /auth/me` and `POST /auth/sign-in` return it. */
export const adminSchema = z.object({
  id: z.string(),
  email: z.string(),
  /** Optional: empty for none (then the email stands for them). */
  name: z.string(),
  role: z.enum(ADMIN_ROLES),
  /** A shop manager's shops; empty for an admin (who has every shop). */
  shopIds: z.array(z.string()),
});
export type Admin = z.infer<typeof adminSchema>;

/** How to call a user: their name, or their email without one. */
export function adminDisplayName(user: Pick<Admin, 'name' | 'email'>): string {
  return user.name || user.email;
}

/** Whether this user may manage the shop: an admin, or one of their shops. */
export function canManageShop(
  user: Pick<Admin, 'role' | 'shopIds'> | null | undefined,
  shopId: string,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const wanted = shopId.toLowerCase();
  return user.shopIds.some((id) => id.toLowerCase() === wanted);
}

/**
 * Adding or editing a user (`POST` / `PUT /admin-users`). A shop manager
 * needs at least one shop, an admin has none (they're left out). The
 * password is required when adding (`adminUserCreateSchema`); when editing,
 * empty keeps the current one.
 */
export const ADMIN_NAME_MAX = 100;
const adminUserFields = {
  name: z
    .string()
    .trim()
    .max(ADMIN_NAME_MAX, { error: `At most ${ADMIN_NAME_MAX} characters` })
    .default(''),
  email: emailSchema,
  role: z.enum(ADMIN_ROLES),
  shopIds: z.array(z.uuid({ error: 'Not a shop' })).max(1000),
};
function shopsForRole<T extends { role: AdminRole; shopIds: string[] }>(
  value: T,
): T {
  return {
    ...value,
    shopIds: value.role === 'admin' ? [] : [...new Set(value.shopIds)],
  };
}
const managerNeedsShops = {
  check: (value: { role: AdminRole; shopIds: string[] }) =>
    value.role === 'admin' || value.shopIds.length > 0,
  params: {
    error: 'Pick at least one shop for a shop manager',
    path: ['shopIds'],
  },
};
export const adminUserCreateSchema = z
  .object({ ...adminUserFields, password: newAdminPasswordSchema })
  .transform(shopsForRole)
  .refine(managerNeedsShops.check, managerNeedsShops.params);
export type AdminUserCreateInput = z.input<typeof adminUserCreateSchema>;
export type AdminUserCreateData = z.output<typeof adminUserCreateSchema>;

export const adminUserUpdateSchema = z
  .object({
    ...adminUserFields,
    /** Empty: keep the current password. */
    password: z.union([z.literal(''), newAdminPasswordSchema]).default(''),
  })
  .transform(shopsForRole)
  .refine(managerNeedsShops.check, managerNeedsShops.params);
export type AdminUserUpdateInput = z.input<typeof adminUserUpdateSchema>;
export type AdminUserUpdateData = z.output<typeof adminUserUpdateSchema>;

/** One user in `GET /admin-users`. */
export type AdminUserListItem = Admin & {
  createdAt: string;
  /** The signed-in user themself. */
  you: boolean;
};

/**
 * `PUT /auth/profile`: your own name (empty for none) and, for an admin,
 * email (left out: unchanged; a shop manager can't change theirs).
 */
export const profileSchema = z.object({
  name: adminUserFields.name,
  email: emailSchema.optional(),
});
export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileData = z.output<typeof profileSchema>;

/** `PUT /auth/password`: your own password. */
export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, { error: 'Enter your current password' })
    .max(MAX_PASSWORD_LENGTH, { error: 'This password is too long' }),
  newPassword: newAdminPasswordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export type ChangePasswordData = z.output<typeof changePasswordSchema>;
