import type {
  CustomerAccount,
  Order,
  OrderListItem,
  OrganizationInvitation,
  OrganizationLocation,
  OrganizationMember,
} from '@ecomshop/shared';
import { cookies, headers } from 'next/headers';
import { API } from './api';

// Customers' accounts: this app's server talks to the API for the visitor
// (`/storefront/shops/:shopId/account/…`); the browser never does. The
// session is the API's token, kept in an HttpOnly cookie of this site.

export const SESSION_COOKIE = 'session';
/** As long as the API keeps a session. */
const SESSION_SECONDS = 30 * 24 * 60 * 60;

export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Only in a server action: cookies can't be set while a page renders. */
export async function setSession(token: string | null): Promise<void> {
  const store = await cookies();
  if (token === null) {
    store.delete(SESSION_COOKIE);
    return;
  }
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
}

export type ApiAnswer<T> =
  { ok: true; status: number; data: T } | { ok: false; status: number };

/**
 * One call to the shop's account API, with the visitor's session if they
 * have one and their address (the API limits sign-in tries per address).
 * Status 0: the API gave no answer.
 */
export async function accountApi<T>(
  shopId: string,
  path: string,
  options: { method?: string; body?: unknown; anonymous?: boolean } = {},
): Promise<ApiAnswer<T>> {
  const token = options.anonymous ? null : await sessionToken();
  const incoming = await headers();
  const address =
    incoming.get('cf-connecting-ip') ??
    incoming.get('x-forwarded-for')?.split(',')[0]?.trim();
  try {
    const response = await fetch(
      `${API}/storefront/shops/${shopId}/account/${path}`,
      {
        method: options.method ?? 'GET',
        headers: {
          ...(options.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(address ? { 'x-forwarded-for': address } : {}),
        },
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: 'no-store',
      },
    );
    if (!response.ok) return { ok: false, status: response.status };
    const text = await response.text();
    return {
      ok: true,
      status: response.status,
      data: (text ? JSON.parse(text) : null) as T,
    };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** The signed-in customer; null without a (still valid) session. */
export async function getAccount(
  shopId: string,
): Promise<CustomerAccount | null> {
  if (!(await sessionToken())) return null;
  const answer = await accountApi<CustomerAccount>(shopId, 'me');
  return answer.ok ? answer.data : null;
}

async function list<T>(shopId: string, path: string): Promise<T[]> {
  const answer = await accountApi<T[]>(shopId, path);
  return answer.ok ? answer.data : [];
}

/** The delivery addresses the member may use. */
export const getLocations = (shopId: string) =>
  list<OrganizationLocation>(shopId, 'locations');
export const getMembers = (shopId: string) =>
  list<OrganizationMember>(shopId, 'members');
/** The member's orders (the organization's, if they may see them). */
export const getOrders = (shopId: string) =>
  list<OrderListItem>(shopId, 'orders');

/** One order, brought up to date with its payment; null when not theirs. */
export async function getOrder(
  shopId: string,
  id: string,
): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const answer = await accountApi<Order>(shopId, `orders/${id}`);
  return answer.ok ? answer.data : null;
}

export const getInvitations = (shopId: string) =>
  list<OrganizationInvitation>(shopId, 'invitations');
