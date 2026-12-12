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
