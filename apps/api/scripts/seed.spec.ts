import { seedRefusal } from './seed.js';

describe('seedRefusal', () => {
  it('allows a database on this computer', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      expect(
        seedRefusal(`postgres://u:p@${host}:5432/db`, 'development'),
      ).toBeNull();
    }
    expect(seedRefusal('postgres://u:p@localhost/db', undefined)).toBeNull();
  });

  it('refuses any other host', () => {
    expect(seedRefusal('postgres://u:p@db:5432/ecomshop', undefined)).toMatch(
      /not on this computer/,
    );
    expect(
      seedRefusal('postgres://u:p@localhost.example.com/db', undefined),
    ).toMatch(/not on this computer/);
    expect(seedRefusal('postgres:///db?host=/tmp', undefined)).toMatch(
      /not on this computer/,
    );
  });

  it('refuses production, even on localhost', () => {
    expect(seedRefusal('postgres://u:p@localhost/db', 'production')).toBe(
      'NODE_ENV is production',
    );
  });

  it('refuses something that is not a URL', () => {
    expect(seedRefusal('not a url', undefined)).toMatch(/not a URL/);
  });
});
