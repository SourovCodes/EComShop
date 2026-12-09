import { z } from 'zod';

/** The longest password the API hashes (scrypt refuses more than 4 KiB). */
export const MAX_PASSWORD_LENGTH = 1024;
/** The shortest password allowed for a new admin account. */
export const MIN_ADMIN_PASSWORD_LENGTH = 12;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter an email address like name@example.ch' }));

/** What the admin sign-in form sends to `POST /auth/sign-in`. */
export const signInSchema = z.object({
  email: emailSchema,
  // Not trimmed: spaces may be part of a password.
  password: z
    .string()
    .min(1, { error: 'Enter your password' })
    .max(MAX_PASSWORD_LENGTH, { error: 'This password is too long' }),
});
export type SignInInput = z.input<typeof signInSchema>;
export type SignInData = z.output<typeof signInSchema>;

/** A new admin's password: long enough to resist guessing. */
export const newAdminPasswordSchema = z
  .string()
  .min(MIN_ADMIN_PASSWORD_LENGTH, {
    error: `Use at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`,
  })
  .max(MAX_PASSWORD_LENGTH, { error: 'This password is too long' });

/** The signed-in admin, as `GET /auth/me` and `POST /auth/sign-in` return it. */
export const adminSchema = z.object({
  id: z.string(),
  email: z.string(),
});
export type Admin = z.infer<typeof adminSchema>;
