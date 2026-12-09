import { describe, expect, it } from 'vitest';
import { newAdminPasswordSchema, signInSchema } from './auth.js';

describe('signInSchema', () => {
  it('normalises the email and keeps the password as typed', () => {
    expect(
      signInSchema.parse({ email: '  Admin@Example.CH ', password: ' a b ' }),
    ).toEqual({ email: 'admin@example.ch', password: ' a b ' });
  });

  it('rejects a malformed email and an empty password', () => {
    const result = signInSchema.safeParse({ email: 'admin', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      'email',
      'password',
    ]);
  });

  it('rejects a password longer than the API hashes', () => {
    expect(
      signInSchema.safeParse({ email: 'a@b.ch', password: 'x'.repeat(1025) })
        .success,
    ).toBe(false);
  });
});

describe('newAdminPasswordSchema', () => {
  it('needs at least 12 characters', () => {
    expect(newAdminPasswordSchema.safeParse('short-pass1').success).toBe(false);
    expect(newAdminPasswordSchema.safeParse('long-enough-1').success).toBe(
      true,
    );
  });
});
