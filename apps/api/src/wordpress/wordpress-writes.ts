import type { WordPressWriteAccess } from '@ecomshop/shared';

/** What the rule reads from the API's environment. */
export type WriteSettings = { get(name: string): string | undefined };

/**
 * Whether this API may write to a shop's WordPress site, and why:
 * - `test-site`: its address ends in `.local` (a local test site, as Local
 *   and similar tools make), always, whatever the settings;
 * - `live`: the live API (`NODE_ENV=production` and `WORDPRESS_WRITES=on`,
 *   set only on FlyWP's Environment page);
 * - `off`: anywhere else, so a local run with a real shop's keys can't
 *   change that shop.
 */
export function wordpressWriteAccess(
  siteUrl: string,
  settings: WriteSettings,
): WordPressWriteAccess {
  if (isTestSite(siteUrl)) return 'test-site';
  return settings.get('NODE_ENV') === 'production' &&
    settings.get('WORDPRESS_WRITES') === 'on'
    ? 'live'
    : 'off';
}

/** A `.local` address: a test site on this computer or network. */
export function isTestSite(siteUrl: string): boolean {
  try {
    return new URL(siteUrl).hostname.toLowerCase().endsWith('.local');
  } catch {
    return false;
  }
}

/**
 * Whether WordPress would refuse to fetch a file from this address: it
 * fetches pictures with `wp_safe_remote_get`, which refuses this computer
 * and private networks (as our media are in development,
 * http://localhost:4000/media/…).
 */
export function isLocalAddress(address: string): boolean {
  let host: string;
  try {
    host = new URL(address).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return true;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') {
    return true;
  }
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 169 && b === 254)
  );
}
