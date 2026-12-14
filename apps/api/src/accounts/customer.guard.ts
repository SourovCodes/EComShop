import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AccountContext } from './account-context.js';
import { CustomerSessionsService } from './customer-sessions.service.js';

type AccountRequest = {
  params: Record<string, string | undefined>;
  headers: Record<string, string | string[] | undefined>;
  account?: AccountContext;
  accountToken?: string;
};

/** The token of `Authorization: Bearer <token>`, if the request has one. */
export function bearerToken(request: {
  headers: Record<string, string | string[] | undefined>;
}): string | null {
  const header = request.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(value ?? '');
  return match ? match[1] : null;
}

/**
 * Lets a request through only with a customer's session for the shop in
 * its address (401 otherwise), and puts who it is on the request
 * (`@Account()`). These routes are `@Public()` for the admin's guard.
 */
@Injectable()
export class CustomerGuard implements CanActivate {
  constructor(private readonly sessions: CustomerSessionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AccountRequest>();
    const token = bearerToken(request);
    const shopId = request.params.shopId;
    const account =
      token && shopId && /^[0-9a-f-]{36}$/i.test(shopId)
        ? await this.sessions.read(shopId, token)
        : null;
    if (!account) throw new UnauthorizedException('Sign in to continue');
    request.account = account;
    request.accountToken = token ?? undefined;
    return true;
  }
}
