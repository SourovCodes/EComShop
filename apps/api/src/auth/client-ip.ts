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
