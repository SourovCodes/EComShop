import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { HealthIndicatorService } from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** How long the database gets to answer before it counts as down. */
export const PING_TIMEOUT_MS = 2000;

/** Reports the database as up if it answers a trivial query in time. */
@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    private readonly indicator: HealthIndicatorService,
    @InjectDrizzle() private readonly db: NodePgDatabase,
  ) {}

  async pingCheck(key: string) {
    const check = this.indicator.check(key);
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`No answer within ${PING_TIMEOUT_MS} ms`)),
        PING_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([this.db.execute(sql`select 1`), timeout]);
      return check.up();
    } catch (error) {
      // The endpoint is public: log the details, don't return them.
      this.logger.warn(`Database check failed: ${describeError(error)}`);
      return check.down({ message: 'Database unreachable' });
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * The most useful text for an error: Drizzle wraps the driver's error in
 * `cause`, and a refused connection to several addresses is an
 * AggregateError whose own message is empty.
 */
export function describeError(error: unknown): string {
  const inner =
    error instanceof Error && error.cause !== undefined ? error.cause : error;
  if (inner instanceof AggregateError) {
    return inner.errors.map(describeError).join('; ');
  }
  if (inner instanceof Error) {
    const code = (inner as { code?: unknown }).code;
    const text = inner.message || inner.name;
    return typeof code === 'string' && !text.includes(code)
      ? `${code} ${text}`
      : text;
  }
  return String(inner);
}
