import { connectionConfig, DEV_DATABASE_URL } from './connection.js';

describe('connectionConfig', () => {
  it('uses DATABASE_URL when set', () => {
    const url = 'postgres://u@db:5432/app';
    expect(connectionConfig({ DATABASE_URL: url }).connectionString).toBe(url);
  });

  it('falls back to the dev database outside production', () => {
    expect(connectionConfig({}).connectionString).toBe(DEV_DATABASE_URL);
    expect(connectionConfig({ NODE_ENV: 'test' }).connectionString).toBe(
      DEV_DATABASE_URL,
    );
  });

  it('refuses to guess in production', () => {
    expect(() => connectionConfig({ NODE_ENV: 'production' })).toThrow(
      'DATABASE_URL must be set in production',
    );
  });
});
