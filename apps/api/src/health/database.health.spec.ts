import { HealthIndicatorService } from '@nestjs/terminus';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  DatabaseHealthIndicator,
  describeError,
  PING_TIMEOUT_MS,
} from './database.health.js';

function indicatorWith(execute: () => Promise<unknown>) {
  const db = { execute } as unknown as NodePgDatabase;
  return new DatabaseHealthIndicator(new HealthIndicatorService(), db);
}

describe('DatabaseHealthIndicator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it('reports down when the database never answers', async () => {
    vi.useFakeTimers();
    const pending = indicatorWith(() => new Promise(() => {})).pingCheck(
      'database',
    );
    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS);
    expect(await pending).toEqual({
      database: { status: 'down', message: 'Database unreachable' },
    });
  });
});

describe('describeError', () => {
  function refused(address: string) {
    return Object.assign(new Error(`connect ECONNREFUSED ${address}`), {
      code: 'ECONNREFUSED',
    });
  }

  it('uses the wrapped driver error', () => {
    const error = new Error('Failed query: select 1', {
      cause: Object.assign(new Error('password authentication failed'), {
        code: '28P01',
      }),
    });
    expect(describeError(error)).toBe('28P01 password authentication failed');
  });

  it('lists every address of a refused connection', () => {
    const error = new Error('Failed query: select 1', {
      cause: new AggregateError([
        refused('::1:5432'),
        refused('127.0.0.1:5432'),
      ]),
    });
    expect(describeError(error)).toBe(
      'connect ECONNREFUSED ::1:5432; connect ECONNREFUSED 127.0.0.1:5432',
    );
  });

  it('handles values that are not errors', () => {
    expect(describeError('boom')).toBe('boom');
  });
});
