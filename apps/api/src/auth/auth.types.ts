import type { Admin } from '@ecomshop/shared';

/** The signed-in admin, as routes see it (`@CurrentUser()`). */
export type AdminUser = Admin;

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AdminUser;
    // The session store reads the admin with the session (one query).
    sessionExtra: { user?: AdminUser };
  }
}
