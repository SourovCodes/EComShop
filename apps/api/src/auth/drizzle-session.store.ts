import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type SessionRecord,
  type SessionStore,
} from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { adminUsers, sessions } from '../db/schema.js';
import { toAdmin, userShopIds } from './admin-user.js';

type SessionRow = typeof sessions.$inferSelect;

function toRecord(row: SessionRow): SessionRecord {
  // Optional fields come back absent, never null (SessionStore's rule).
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: row.lastActiveAt,
    ...(row.mfa === 'pending' || row.mfa === 'verified'
      ? { mfa: row.mfa }
      : {}),
    ...(row.metadata ? { metadata: row.metadata } : {}),
  };
}

/** Keeps @nestjs/authentication's sessions in PostgreSQL. */
@Injectable()
export class DrizzleSessionStore implements SessionStore {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this });
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    // The admin comes in the same query; the cast matches the text column.
    // A shop manager's shops come along, so every request sees the role
    // and shops as they are now (a change applies on the next request).
    const [row] = await this.db
      .select({
        session: sessions,
        admin: adminUsers,
        shopIds: userShopIds,
      })
      .from(sessions)
      .leftJoin(adminUsers, sql`${adminUsers.id}::text = ${sessions.userId}`)
      .where(eq(sessions.id, id));
    if (!row) return undefined;
    const user = row.admin ? toAdmin(row.admin, row.shopIds) : undefined;
    return { ...toRecord(row.session), extra: { user } };
  }

  async createSession(record: SessionRecord): Promise<void> {
    // Keep the table bounded: drop sessions that have run out.
    await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, record.createdAt));
    await this.db.insert(sessions).values({
      id: record.id,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      lastActiveAt: record.lastActiveAt,
      mfa: record.mfa ?? null,
      metadata: record.metadata ?? null,
    });
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    // One conditional write: never revives a deleted session, only moves forward.
    await this.db
      .update(sessions)
      .set({ lastActiveAt })
      .where(and(eq(sessions.id, id), lt(sessions.lastActiveAt, lastActiveAt)));
  }

  async deleteSession(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(sessions)
      .where(eq(sessions.id, id))
      .returning({ id: sessions.id });
    return deleted.length > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, userId));
    return rows.map(toRecord);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.userId, userId));
  }
}
