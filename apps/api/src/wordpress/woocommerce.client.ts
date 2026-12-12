import { BadGatewayException, Injectable } from '@nestjs/common';
import type { WordPressConnectionTest } from '@ecomshop/shared';

/** A shop's site and its WooCommerce REST API key pair, opened. */
export type WooCommerceSite = {
  url: string;
  consumerKey: string;
  consumerSecret: string;
};

/** A WordPress site answers in a second or two; don't hold a request longer. */
const TIMEOUT_MS = 15_000;

/** WordPress's REST API index: `GET /wp-json/`. */
type RestIndex = { name?: unknown; namespaces?: unknown };

/**
 * Talks to a shop's WordPress site through WooCommerce's REST API
 * (`/wp-json/wc/v3`), with the key pair as HTTP Basic auth (WooCommerce
 * takes it over https). Every failure becomes a 502 with a message the
 * admin shows as it is. Reads only, for now.
 */
@Injectable()
export class WooCommerceClient {
  /**
   * Checks the site and the keys, changing nothing: the site's name (and
   * that WooCommerce's API is there), then how many products and
   * categories the keys can read.
   */
  async test(site: WooCommerceSite): Promise<WordPressConnectionTest> {
    const index = await this.request(site, '/wp-json/', { auth: false });
    const { name, namespaces } = (index.body ?? {}) as RestIndex;
    if (!Array.isArray(namespaces)) {
      throw new BadGatewayException(
        `${site.url} answered, but not like a WordPress site’s REST API (${site.url}/wp-json/)`,
      );
    }
    if (!namespaces.includes('wc/v3')) {
      throw new BadGatewayException(
        'This WordPress site has no WooCommerce REST API (wc/v3): is WooCommerce installed and active?',
      );
    }
    const [products, categories] = await Promise.all([
      this.count(site, '/wp-json/wc/v3/products'),
      this.count(site, '/wp-json/wc/v3/products/categories'),
    ]);
    return {
      siteName: typeof name === 'string' ? decodeHtml(name).trim() : '',
      products,
      categories,
    };
  }

  /** A list's total (WordPress's X-WP-Total), reading one item. */
  private async count(site: WooCommerceSite, path: string): Promise<number> {
    const { headers } = await this.request(
      site,
      `${path}?per_page=1&_fields=id`,
      { auth: true },
    );
    const total = Number(headers.get('x-wp-total'));
    if (!Number.isInteger(total) || total < 0) {
      throw new BadGatewayException(
        `WooCommerce didn’t say how many there are (${path})`,
      );
    }
    return total;
  }

  private async request(
    site: WooCommerceSite,
    path: string,
    { auth }: { auth: boolean },
  ): Promise<{ body: unknown; headers: Headers }> {
    const url = `${site.url}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          ...(auth
            ? {
                Authorization: `Basic ${Buffer.from(
                  `${site.consumerKey}:${site.consumerSecret}`,
                ).toString('base64')}`,
              }
            : {}),
        },
        // A redirect would drop the key on the way (or send it elsewhere):
        // the saved address must be the site's own.
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new BadGatewayException(
        error instanceof Error && error.name === 'TimeoutError'
          ? `${site.url} didn’t answer within ${TIMEOUT_MS / 1000} seconds`
          : `Couldn’t reach ${site.url}`,
      );
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      throw new BadGatewayException(
        location
          ? `${site.url} redirects to ${new URL(location, url).href.replace(/\/wp-json\/.*$/, '')}: save that address instead`
          : `${site.url} redirects elsewhere (HTTP ${response.status})`,
      );
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new BadGatewayException(failure(site.url, path, response, body));
    }
    if (body === null) {
      throw new BadGatewayException(
        `${site.url} didn’t answer with JSON (${path}): is this the WordPress site’s address?`,
      );
    }
    return { body, headers: response.headers };
  }
}

/** What a refused request says, with WooCommerce's own message if any. */
function failure(
  siteUrl: string,
  path: string,
  response: Response,
  body: unknown,
): string {
  const said = (body as { message?: unknown } | null)?.message;
  const reason =
    typeof said === 'string' && said.trim()
      ? ` (${decodeHtml(said.replace(/<[^>]*>/g, '')).trim()})`
      : '';
  if (response.status === 401 || response.status === 403) {
    return `WooCommerce refused the key (HTTP ${response.status})${reason}: check the consumer key and secret, and that the key may read`;
  }
  if (response.status === 404) {
    return path === '/wp-json/'
      ? `No WordPress REST API at ${siteUrl}/wp-json/: is this the WordPress site’s address?`
      : `WooCommerce has no ${path} here (HTTP 404)${reason}`;
  }
  return `${siteUrl} answered HTTP ${response.status}${reason}`;
}

/** The few entities WordPress puts in names and messages. */
function decodeHtml(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
