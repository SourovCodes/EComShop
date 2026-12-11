import { clientIp, signInAccountKey } from './rate-limit.js';

describe('clientIp', () => {
  it("prefers Cloudflare's header, then the first forwarded address", () => {
    expect(
      clientIp({
        headers: {
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '10.0.0.1',
        },
        ip: '172.18.0.4',
      }),
    ).toBe('203.0.113.7');
    expect(
      clientIp({
        headers: { 'x-forwarded-for': '198.51.100.2, 10.0.0.1' },
        ip: '172.18.0.4',
      }),
    ).toBe('198.51.100.2');
    expect(clientIp({ headers: {}, ip: '172.18.0.4' })).toBe('172.18.0.4');
  });
});

describe('signInAccountKey', () => {
  const from = (ip: string, email: unknown) => ({
    headers: { 'cf-connecting-ip': ip },
    body: { email },
  });

  it('is the same for one account from one address, however typed', () => {
    expect(signInAccountKey(from('203.0.113.7', ' Owner@Example.ch '))).toBe(
      signInAccountKey(from('203.0.113.7', 'owner@example.ch')),
    );
  });

  it('differs per address, so others cannot lock the account', () => {
    expect(signInAccountKey(from('203.0.113.7', 'owner@example.ch'))).not.toBe(
      signInAccountKey(from('198.51.100.2', 'owner@example.ch')),
    );
  });

  it('is the signed-in user when there is no email (password change)', () => {
    expect(
      signInAccountKey({ ip: '1.2.3.4', body: {}, user: { id: 'u1' } }),
    ).toBe('user:u1|1.2.3.4');
  });

  it('copes with a missing or odd email', () => {
    expect(signInAccountKey({ ip: '1.2.3.4' })).toBe('|1.2.3.4');
    expect(signInAccountKey(from('1.2.3.4', { $ne: 1 }))).toBe('|1.2.3.4');
  });
});
