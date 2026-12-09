import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { emailSchema, newAdminPasswordSchema } from '@ecomshop/shared';
import { count, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { adminUsers, type AdminUserRow } from '../db/schema.js';
import type { AdminUser } from './auth.types.js';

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

  async create(email: string, password: string): Promise<AdminUser> {
    const [row] = await this.db
      .insert(adminUsers)
      .values({ email, passwordHash: await this.hasher.hash(password) })
      .returning({ id: adminUsers.id, email: adminUsers.email });
    return row;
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
    await this.db
      .insert(adminUsers)
      .values({
        email: email.data,
        passwordHash: await this.hasher.hash(password.data),
      })
      .onConflictDoNothing();
    this.logger.log(`Created the first admin account: ${email.data}`);
  }
}
