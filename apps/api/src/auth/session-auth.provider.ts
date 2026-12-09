import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import type { AdminUser } from './auth.types.js';

/** Signs requests in by the session cookie, with the admin the store read. */
@Injectable()
export class SessionAuth extends SessionCookieProvider<AdminUser> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  /** `null` (the admin was deleted) ends the session. */
  protected validate(session: SessionRecord): AdminUser | null {
    return session.extra?.user ?? null;
  }
}
