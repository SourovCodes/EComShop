import { HealthIndicatorService } from '@nestjs/terminus';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DatabaseHealthIndicator } from './database.health.js';

function indicatorWith(execute: () => Promise<unknown>) {
  const db = { execute } as unknown as NodePgDatabase;
  return new DatabaseHealthIndicator(new HealthIndicatorService(), db);
}

describe('DatabaseHealthIndicator', () => {
  it('reports up when the database answers', async () => {
    const result = await indicatorWith(() => Promise.resolve()).pingCheck(
      'database',
    );
    expect(result).toEqual({ database: { status: 'up' } });
  });

  it('reports down without leaking the error when the query fails', async () => {
    const result = await indicatorWith(() =>
      Promise.reject(new Error('connection refused')),
    ).pingCheck('database');
    expect(result).toEqual({
      database: { status: 'down', message: 'Database unreachable' },
    });
  });
});
