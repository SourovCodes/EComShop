/**
 * The visitor's IP address, for rate limits. Requests reach the API through
 * Cloudflare, FlyWP's proxy and (for the admin) its nginx, so `req.ip` is a
 * proxy's address: prefer Cloudflare's header, then the first forwarded one.
 * Both can be forged by a client that skips Cloudflare, which is why sign-in
 * is also limited per email address.
 */
export function clientIp(request: {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
}): string {
  const headers = request.headers ?? {};
  const first = (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim();
  return (
    first(headers['cf-connecting-ip']) ||
    first(headers['x-forwarded-for']) ||
    request.ip ||
    'unknown'
  );
}

/**
 * The key for the per-account limit: the account together with the
 * address, so failing on purpose from elsewhere can't lock anyone out. The
 * account is the email signing in, or the signed-in user changing their
 * password.
 */
export function signInAccountKey(request: {
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  user?: { id?: unknown } | null;
}): string {
  const email = (request.body as { email?: unknown } | undefined)?.email;
  const account =
    typeof email === 'string'
      ? email.trim().toLowerCase()
      : typeof request.user?.id === 'string'
        ? `user:${request.user.id}`
        : '';
  return `${account}|${clientIp(request)}`;
}
