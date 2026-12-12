import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  emailSchema,
  newAdminPasswordSchema,
  type Admin,
  type AdminUserCreateData,
  type AdminUserListItem,
  type AdminUserUpdateData,
} from '@ecomshop/shared';
import { asc, count, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
  pgErrorCode,
} from '../catalog/db-errors.js';
import {
  adminUserShops,
  adminUsers,
  shops,
  type AdminUserRow,
} from '../db/schema.js';
import { toAdmin, userShopIds } from './admin-user.js';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

@Injectable()
export class AdminUsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly hasher: PasswordHasher,
    private readonly config: ConfigService,
  ) {}

  async findByEmail(email: string): Promise<AdminUserRow | undefined> {
    const [row] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.email, email));
    return row;
  }

  /** Stores a fresh hash when the stored one uses older parameters. */
  async updatePasswordHash(id: string, password: string): Promise<void> {
    await this.db
      .update(adminUsers)
      .set({ passwordHash: await this.hasher.hash(password) })
      .where(eq(adminUsers.id, id));
  }

  /** The user with their role and shops, as the API answers it. */
  async get(id: string): Promise<Admin> {
    const [row] = await this.db
      .select({ user: adminUsers, shopIds: userShopIds })
      .from(adminUsers)
      .where(eq(adminUsers.id, id));
    if (!row) throw new NotFoundException('User not found');
    return toAdmin(row.user, row.shopIds);
  }

  /** Everyone who can sign in: by name, then those without one by email. */
  async list(currentId: string): Promise<AdminUserListItem[]> {
    const rows = await this.db
      .select({ user: adminUsers, shopIds: userShopIds })
      .from(adminUsers)
      .orderBy(
        sql`${adminUsers.name} = ''`,
        sql`lower(${adminUsers.name})`,
        asc(adminUsers.email),
      );
    return rows.map(({ user, shopIds }) => ({
      ...toAdmin(user, shopIds),
      createdAt: user.createdAt.toISOString(),
      you: user.id === currentId,
    }));
  }

  /** Adds a user with a first password; 409 when the email is taken. */
  async create(input: AdminUserCreateData): Promise<Admin> {
    const passwordHash = await this.hasher.hash(input.password);
    const id = await this.write(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(adminUsers)
          .values({
            email: input.email,
            name: input.name,
            role: input.role,
            passwordHash,
          })
          .returning({ id: adminUsers.id });
        await this.setShops(tx, row.id, input.shopIds);
        return row.id;
      }),
    );
    return this.get(id);
  }

  /**
   * Changes a user's name, email, role, shops and (when given) password. You
   * can't change your own role, and there is always an admin left (409).
   * Answers whether the password changed: then their sessions must end.
   */
  async update(
    id: string,
    input: AdminUserUpdateData,
    currentId: string,
  ): Promise<{ user: Admin; passwordChanged: boolean }> {
    const passwordHash = input.password
      ? await this.hasher.hash(input.password)
      : undefined;
    await this.write(() =>
      this.db.transaction(async (tx) => {
        await lockUsers(tx);
        const [before] = await tx
          .select({ role: adminUsers.role })
          .from(adminUsers)
          .where(eq(adminUsers.id, id));
        if (!before) throw new NotFoundException('User not found');
        if (id === currentId && input.role !== before.role) {
          throw new ConflictException('You can’t change your own role');
        }
        if (before.role === 'admin' && input.role !== 'admin') {
          await assertAnotherAdmin(tx, id);
        }
        await tx
          .update(adminUsers)
          .set({
            email: input.email,
            name: input.name,
            role: input.role,
            ...(passwordHash && { passwordHash }),
          })
          .where(eq(adminUsers.id, id));
        await tx.delete(adminUserShops).where(eq(adminUserShops.userId, id));
        await this.setShops(tx, id, input.shopIds);
      }),
    );
    return { user: await this.get(id), passwordChanged: !!passwordHash };
  }

  /** Deletes a user. Not yourself, and not the last admin (409). */
  async remove(id: string, currentId: string): Promise<void> {
    if (id === currentId) {
      throw new ConflictException('You can’t remove yourself');
    }
    await this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const [user] = await tx
        .select({ role: adminUsers.role })
        .from(adminUsers)
        .where(eq(adminUsers.id, id));
      if (!user) throw new NotFoundException('User not found');
      if (user.role === 'admin') await assertAnotherAdmin(tx, id);
      // Their shops go with them (on delete cascade).
      await tx.delete(adminUsers).where(eq(adminUsers.id, id));
    });
  }

  /** Changes your own password; 400 when the current one is wrong. */
  async changePassword(
    id: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const [row] = await this.db
      .select({ passwordHash: adminUsers.passwordHash })
      .from(adminUsers)
      .where(eq(adminUsers.id, id));
    if (
      !row ||
      !(await this.hasher.verify(currentPassword, row.passwordHash))
    ) {
      throw new BadRequestException('Your current password is wrong');
    }
    await this.updatePasswordHash(id, newPassword);
  }

  /** Sets someone's name (empty for none) and email (when given; 409 when taken). */
  async setProfile(
    id: string,
    profile: { name: string; email?: string },
  ): Promise<void> {
    await this.write(() =>
      this.db
        .update(adminUsers)
        .set({
          name: profile.name,
          ...(profile.email !== undefined && { email: profile.email }),
        })
        .where(eq(adminUsers.id, id)),
    );
  }

  /** Links a shop manager to their shops; 400 for a shop that doesn't exist. */
  private async setShops(tx: Tx, userId: string, shopIds: string[]) {
    if (shopIds.length === 0) return;
    const found = await tx
      .select({ id: shops.id })
      .from(shops)
      .where(inArray(shops.id, shopIds));
    if (found.length !== shopIds.length) {
      throw new BadRequestException('One of these shops doesn’t exist');
    }
    await tx
      .insert(adminUserShops)
      .values(shopIds.map((shopId) => ({ userId, shopId })));
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        throw new ConflictException('Someone already uses this email');
      }
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw new BadRequestException('One of these shops doesn’t exist');
      }
      throw error;
    }
  }

  async count(): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(adminUsers);
    return row.value;
  }

  /**
   * Creates the first admin from ADMIN_EMAIL and ADMIN_PASSWORD when there
   * is no admin yet. Does nothing once one exists, so the variables can
   * stay set (or be removed) afterwards.
   */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.ensureFirstAdmin();
    } catch (error) {
      // The API still serves health checks; sign-in waits for the database.
      this.logger.error(
        `Could not check for the first admin: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async ensureFirstAdmin(): Promise<void> {
    if ((await this.count()) > 0) return;

    const rawEmail = this.config.get<string>('ADMIN_EMAIL');
    const rawPassword = this.config.get<string>('ADMIN_PASSWORD');
    if (!rawEmail || !rawPassword) {
      this.logger.warn(
        'No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD and restart the API to create the first one.',
      );
      return;
    }
    const email = emailSchema.safeParse(rawEmail);
    const password = newAdminPasswordSchema.safeParse(rawPassword);
    if (!email.success || !password.success) {
      this.logger.error(
        `First admin not created: ${
          !email.success
            ? 'ADMIN_EMAIL is not an email address'
            : `ADMIN_PASSWORD: ${password.error?.issues[0]?.message}`
        }.`,
      );
      return;
    }
    // The unique email index stops a second instance creating it twice.
    const created = await this.db
      .insert(adminUsers)
      .values({
        email: email.data,
        passwordHash: await this.hasher.hash(password.data),
      })
      .onConflictDoNothing()
      .returning({ id: adminUsers.id });
    if (created.length > 0) {
      this.logger.log(`Created the first admin account: ${email.data}`);
    }
  }
}

/**
 * One change to users' roles at a time, so two admins taking away each
 * other's role can't both pass the check and leave no admin.
 */
async function lockUsers(tx: Tx) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin_users'))`);
}

/** 409 unless an admin other than `id` remains. */
async function assertAnotherAdmin(tx: Tx, id: string) {
  const [{ value }] = await tx
    .select({ value: count() })
    .from(adminUsers)
    .where(sql`${adminUsers.role} = 'admin' and ${adminUsers.id} <> ${id}`);
  if (value === 0) {
    throw new ConflictException('There must always be at least one admin');
  }
}
