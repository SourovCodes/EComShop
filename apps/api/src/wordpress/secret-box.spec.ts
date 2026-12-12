import { randomBytes } from 'node:crypto';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { SecretBox } from './secret-box.js';

const box = (key: string | undefined) =>
  new SecretBox({ get: () => key } as unknown as ConfigService);
const key = () => randomBytes(32).toString('base64');

describe('SecretBox', () => {
  it('opens what it sealed, in the same place', () => {
    const secrets = box(key());
    const sealed = secrets.seal(
      'cs_secret',
      'shop_wordpress:1:consumer_secret',
    );
    expect(sealed).not.toContain('cs_secret');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(secrets.open(sealed, 'shop_wordpress:1:consumer_secret')).toBe(
      'cs_secret',
    );
  });

  it('seals the same text differently each time', () => {
    const secrets = box(key());
    expect(secrets.seal('same', 'here')).not.toBe(secrets.seal('same', 'here'));
  });

  it('refuses a value moved to another place (409)', () => {
    const secrets = box(key());
    const sealed = secrets.seal('ck_key', 'shop_wordpress:1:consumer_key');
    expect(() => secrets.open(sealed, 'shop_wordpress:2:consumer_key')).toThrow(
      ConflictException,
    );
  });

  it('refuses a value sealed with another key, or changed (409)', () => {
    const sealed = box(key()).seal('ck_key', 'here');
    expect(() => box(key()).open(sealed, 'here')).toThrow(ConflictException);
    const secrets = box(key());
    const good = secrets.seal('ck_key', 'here');
    const [version, iv, tag, data] = good.split('.');
    const flipped = `${data[0] === 'A' ? 'B' : 'A'}${data.slice(1)}`;
    expect(() =>
      secrets.open([version, iv, tag, flipped].join('.'), 'here'),
    ).toThrow(ConflictException);
    expect(() => secrets.open('plain text', 'here')).toThrow(ConflictException);
  });

  it.each([undefined, '', 'too short', randomBytes(16).toString('base64')])(
    'is not ready without a 32-byte key (%j): 503',
    (value) => {
      const secrets = box(value);
      expect(secrets.isReady()).toBe(false);
      expect(() => secrets.seal('x', 'here')).toThrow(
        ServiceUnavailableException,
      );
    },
  );
});
