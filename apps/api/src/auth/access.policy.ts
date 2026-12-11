import type { ExecutionContext } from '@nestjs/common';
import { Policy } from '@nestjs/authorization';
import { canManageShop } from '@ecomshop/shared';
import type { AdminUser } from './auth.types.js';

/**
 * Who may use a route (`@Can(AccessPolicy, …)`). Every route names one of
 * these (or is `@Public()`): `@nestjs/authorization` denies a route that
 * names none, so a new route is closed until it says who may use it.
 */
@Policy()
export class AccessPolicy {
  /** Admins only: everything not tied to one shop. */
  admin(user: AdminUser | null): boolean {
    return user?.role === 'admin';
  }

  /** Anyone signed in, shop managers too (reading products, say). */
  signedIn(user: AdminUser | null): boolean {
    return user !== null;
  }

  /** The shop's: an admin, or a shop manager assigned to it. */
  shop(user: AdminUser | null, shopId: string): boolean {
    return canManageShop(user, shopId);
  }
}

/** Reads a shop id from the route, for `@Can(AccessPolicy, 'shop', …)`. */
export function shopParam(name: 'shopId' | 'id') {
  return (context: ExecutionContext) =>
    [
      context
        .switchToHttp()
        .getRequest<{ params: Record<string, string | undefined> }>().params[
        name
      ] ?? '',
    ] as const;
}
