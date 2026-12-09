import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { HealthIndicatorService } from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** Reports the database as up if it answers a trivial query. */
@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    private readonly indicator: HealthIndicatorService,
    @InjectDrizzle() private readonly db: NodePgDatabase,
  ) {}

  async pingCheck(key: string) {
    const check = this.indicator.check(key);
    try {
      await this.db.execute(sql`select 1`);
      return check.up();
    } catch (error) {
      // The endpoint is public: log the details, don't return them.
      const cause = error instanceof Error ? (error.cause ?? error) : error;
      this.logger.warn(`Database check failed: ${String(cause)}`);
      return check.down({ message: 'Database unreachable' });
    }
  }
}
