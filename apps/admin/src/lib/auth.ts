import type { Admin, SignInData } from '@ecomshop/shared';
import { api, ApiError } from './api';
import { queryClient } from './query-client';
import { rememberCategoryShop } from '@/components/categories/category-tree';
import { rememberListSearch } from '@/components/products/product-list';

// The signed-in admin, asked from the API once and then kept until sign-in,
// sign-out or an expired session changes it.
let current: Promise<Admin | null> | undefined;

/** The signed-in admin, or `null` when this browser has no session. */
export function getAdmin(): Promise<Admin | null> {
  current ??= api<Admin>('/auth/me').catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return null;
    current = undefined; // a network error: ask again next time
    throw error;
  });
  return current;
}

export async function signIn(input: SignInData): Promise<Admin> {
  const admin = await api<Admin>('/auth/sign-in', {
    method: 'POST',
    body: input,
  });
  current = Promise.resolve(admin);
  queryClient.clear(); // nothing cached from a previous admin
  rememberListSearch({});
  rememberCategoryShop(undefined); // kept in localStorage, so per browser
  return admin;
}

export async function signOut(): Promise<void> {
  await api('/auth/sign-out', { method: 'POST' });
  current = Promise.resolve(null);
  queryClient.clear(); // shops and products stay out of a signed-out tab
  rememberListSearch({});
  rememberCategoryShop(undefined); // kept in localStorage, so per browser
}

/** Forget the admin (the API said the session is gone). */
export function clearAdmin() {
  current = Promise.resolve(null);
}

/**
 * Asks the API who is signed in now, and says whether their name, email,
 * role or shops changed from what this page knew (or they are gone).
 */
export async function refreshAdmin(): Promise<boolean> {
  const before = await current?.catch(() => undefined);
  current = undefined;
  const after = await getAdmin().catch(() => before);
  return JSON.stringify(after) !== JSON.stringify(before);
}

/** Ask the API again next time: the session may have expired meanwhile. */
export function forgetCachedAdmin() {
  current = undefined;
}

/**
 * Where to go after signing in: only a path on this site, never another
 * site (`//evil.example` or `https://…`), so the link can't be abused.
 */
export function safeRedirect(target: unknown): string {
  return typeof target === 'string' &&
    target.startsWith('/') &&
    !target.startsWith('//') &&
    !target.startsWith('/\\')
    ? target
    : '/';
}
