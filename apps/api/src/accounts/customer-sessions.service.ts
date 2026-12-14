import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, gt, lt, ne } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  customers,
  customerSessions,
  organizationMembers,
  organizations,
} from '../db/schema.js';
import { accountContext, type AccountContext } from './account-context.js';

/** A session ends this long after sign-in, whatever its use. */
export const SESSION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
/** `last_seen_at` is written at most this often. */
const SEEN_EVERY_MS = 10 * 60 * 1000;

/** A token for an emailed link or a session: 256 random bits, URL-safe. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What is stored of a token: reading the table gives no usable token. */
export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Customers' sessions. The storefront app keeps the token in its own
 * HttpOnly cookie and sends it as `Authorization: Bearer …`; the browser
 * never talks to the API.
 */
@Injectable()
export class CustomerSessionsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** A new session's token. */
  async start(customerId: string): Promise<string> {
    const token = newToken();
    await this.db.insert(customerSessions).values({
      customerId,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY),
    });
    // Old rows of anyone: nothing else clears them.
    await this.db
      .delete(customerSessions)
      .where(lt(customerSessions.expiresAt, new Date()));
    return token;
  }

  /** Who a token signs in, in this shop; null for none (or expired). */
  async read(shopId: string, token: string): Promise<AccountContext | null> {
    if (token.length < 20 || token.length > 200) return null;
    const [row] = await this.db
      .select({
        session: customerSessions,
        customer: customers,
        member: organizationMembers,
        organization: organizations,
      })
      .from(customerSessions)
      .innerJoin(customers, eq(customers.id, customerSessions.customerId))
      .innerJoin(
        organizationMembers,
        eq(organizationMembers.customerId, customers.id),
      )
      .innerJoin(
        organizations,
        eq(organizations.id, organizationMembers.organizationId),
      )
      .where(
        and(
          eq(customerSessions.tokenHash, tokenHash(token)),
          gt(customerSessions.expiresAt, new Date()),
          eq(customers.shopId, shopId),
        ),
      );
    if (!row) return null;
    if (Date.now() - row.session.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      await this.db
        .update(customerSessions)
        .set({ lastSeenAt: new Date() })
        .where(eq(customerSessions.id, row.session.id));
    }
    return accountContext(row.customer, row.member, row.organization);
  }

  async end(token: string): Promise<void> {
    await this.db
      .delete(customerSessions)
      .where(eq(customerSessions.tokenHash, tokenHash(token)));
  }

  /** Ends every session of a customer, but the one of `keepToken`. */
  async endAll(customerId: string, keepToken?: string): Promise<void> {
    await this.db
      .delete(customerSessions)
      .where(
        and(
          eq(customerSessions.customerId, customerId),
          keepToken
            ? ne(customerSessions.tokenHash, tokenHash(keepToken))
            : undefined,
        ),
      );
  }
}
