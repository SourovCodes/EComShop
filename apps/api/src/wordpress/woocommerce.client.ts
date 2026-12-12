import { createHmac, randomBytes } from 'node:crypto';
import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WordPressConnectionTest } from '@ecomshop/shared';
import { wordpressWriteAccess } from './wordpress-writes.js';

/** A shop's site and its WooCommerce REST API key pair, opened. */
export type WooCommerceSite = {
  url: string;
  consumerKey: string;
  consumerSecret: string;
};

/** A WordPress site answers in a second or two; don't hold a request longer. */
const TIMEOUT_MS = 15_000;
/** A page of 100 products takes the site longer to put together. */
const LIST_TIMEOUT_MS = 30_000;
/** Items a list page asks for (WooCommerce's most). */
const PAGE_SIZE = 100;
/** Pages read at once: quick, without crowding a small site. */
const PAGES_AT_ONCE = 4;
/**
 * How long reading a whole list may take. The admin reaches the API through
 * nginx and Cloudflare, which gives up after 100 s: past this, a clear 502
 * instead of their bare 504.
 */
const LIST_DEADLINE_MS = 80_000;
/** The most items a list is read up to (past it: a 502). */
export const WOOCOMMERCE_LIST_MAX = 50_000;

/** A WooCommerce product, as far as matching needs it. */
export type WooProduct = {
  id: number;
  /** Trimmed; empty when it has none. */
  sku: string;
  name: string;
  status: string;
  type: string;
  /** Its address name (a trashed one's ends in `__trashed`). */
  slug: string;
};

/** Writing takes WooCommerce longer than reading. */
const WRITE_TIMEOUT_MS = 60_000;
/** The most items one batch call takes (WooCommerce's default limit). */
export const WOOCOMMERCE_BATCH_MAX = 100;

/** A picture to set: one already in WordPress's media, or a file to fetch. */
export type WooImageWrite =
  { id: number; alt?: string } | { src: string; alt?: string; name?: string };

/** A category's fields to write (only those given change). */
export type WooCategoryWrite = {
  name?: string;
  slug?: string;
  parent?: number;
  menu_order?: number;
  image?: WooImageWrite;
};

/** A product's fields to write (only those given change). */
export type WooProductWrite = {
  name?: string;
  type?: 'simple';
  status?: 'publish' | 'private';
  /** Its address name (sent only to take `__trashed` off a restored one). */
  slug?: string;
  sku?: string;
  regular_price?: string;
  description?: string;
  short_description?: string;
  manage_stock?: boolean;
  stock_quantity?: number;
  categories?: Array<{ id: number }>;
  images?: WooImageWrite[];
};

export type WooProductBatch = {
  create?: WooProductWrite[];
  update?: Array<WooProductWrite & { id: number }>;
};

/** One product's answer: its id and its pictures' media ids, in order. */
export type WooProductBatchItem =
  { id: number; images: number[] } | { error: string };

/** Options for reading a whole list. */
export type WooListOptions = {
  /** How long the whole list may take (default 80 s, for the admin's wait). */
  deadlineMs?: number;
  /** Stops reading (its reason is thrown). */
  signal?: AbortSignal;
};

export type WooCategoryBatch = {
  create?: WooCategoryWrite[];
  update?: Array<WooCategoryWrite & { id: number }>;
  delete?: number[];
};

/** One batch item's answer: its id, or why WooCommerce refused it. */
export type WooBatchItem = { id: number } | { error: string };

export type WooBatchOutcome = Record<
  'create' | 'update' | 'delete',
  WooBatchItem[]
>;

/** A list as read, with the total WooCommerce gave for it. */
export type WooList<T> = { items: T[]; total: number };

/** A WooCommerce product category (`parent` 0 at the top). */
export type WooCategory = {
  id: number;
  name: string;
  parent: number;
  /** Its place among its siblings (WooCommerce's custom order). */
  menuOrder: number;
  slug: string;
};

/** WordPress's REST API index: `GET /wp-json/`. */
type RestIndex = { name?: unknown; namespaces?: unknown };

/**
 * Talks to a shop's WordPress site through WooCommerce's REST API
 * (`/wp-json/wc/v3`), with the key pair as HTTP Basic auth over https, or
 * signing each request with OAuth 1.0a over http (WooCommerce takes Basic
 * auth only over https). Every failure becomes a 502 with a message the
 * admin shows as it is. Reads only, for now.
 */
@Injectable()
export class WooCommerceClient {
  constructor(@Optional() private readonly config?: ConfigService) {}

  /**
   * Creates, changes and deletes product categories in one call (at most
   * `WOOCOMMERCE_BATCH_MAX` together). Each item answers on its own: its
   * id, or WooCommerce's reason. Refused (403) unless this API may write to
   * the site (`wordpressWriteAccess`).
   */
  async batchCategories(
    site: WooCommerceSite,
    batch: WooCategoryBatch,
    { timeoutMs = WRITE_TIMEOUT_MS }: { timeoutMs?: number } = {},
  ): Promise<WooBatchOutcome> {
    const answer = await this.batch(
      site,
      '/wp-json/wc/v3/products/categories/batch',
      batch,
      timeoutMs,
    );
    return {
      create: answer('create', batch.create?.length ?? 0, 'category').map(
        batchItem,
      ),
      update: answer('update', batch.update?.length ?? 0, 'category').map(
        batchItem,
      ),
      delete: answer('delete', batch.delete?.length ?? 0, 'category').map(
        batchItem,
      ),
    };
  }

  /**
   * Creates and changes products in one call (at most
   * `WOOCOMMERCE_BATCH_MAX`; pictures given by address are fetched by
   * WordPress during the call, so keep batches small). Each answers on its
   * own: its id and pictures' media ids, or WooCommerce's reason. Refused
   * (403) unless this API may write to the site.
   */
  async batchProducts(
    site: WooCommerceSite,
    batch: WooProductBatch,
    {
      timeoutMs = WRITE_TIMEOUT_MS,
      signal,
    }: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<Record<'create' | 'update', WooProductBatchItem[]>> {
    const answer = await this.batch(
      site,
      '/wp-json/wc/v3/products/batch',
      batch,
      timeoutMs,
      signal,
    );
    const product = (value: unknown): WooProductBatchItem => {
      const item = batchItem(value);
      if ('error' in item) return item;
      const images = (value as { images?: unknown }).images;
      return {
        id: item.id,
        images: Array.isArray(images)
          ? images.map((image) => integer((image as { id?: unknown })?.id))
          : [],
      };
    };
    return {
      create: answer('create', batch.create?.length ?? 0, 'product').map(
        product,
      ),
      update: answer('update', batch.update?.length ?? 0, 'product').map(
        product,
      ),
    };
  }

  /**
   * Whether the site's prices are entered with tax (WooCommerce's
   * "Prices entered with tax" setting), or null when it can't be read.
   */
  async pricesIncludeTax(site: WooCommerceSite): Promise<boolean | null> {
    const setting = async (path: string) => {
      try {
        const { body } = await this.request(site, path, { auth: true });
        const value = (body as { value?: unknown } | null)?.value;
        return value === 'yes' ? true : value === 'no' ? false : null;
      } catch {
        return null;
      }
    };
    const [taxes, included] = await Promise.all([
      setting('/wp-json/wc/v3/settings/general/woocommerce_calc_taxes'),
      setting('/wp-json/wc/v3/settings/tax/woocommerce_prices_include_tax'),
    ]);
    // Without taxes the setting does nothing (null: can't tell).
    return taxes === false ? null : included;
  }

  /**
   * The products with these SKUs (at most 100) and their pictures' media
   * ids, in their order: to find what a batch that got no answer did.
   */
  async productsBySku(
    site: WooCommerceSite,
    skus: string[],
  ): Promise<Array<{ id: number; sku: string; images: number[] }>> {
    if (!skus.length) return [];
    const { body } = await this.request(
      site,
      `/wp-json/wc/v3/products?per_page=100&sku=${encodeURIComponent(skus.join(','))}&_fields=id,sku,images`,
      { auth: true, timeoutMs: LIST_TIMEOUT_MS },
    );
    if (!Array.isArray(body)) return [];
    return (body as Array<Record<string, unknown>>).map((row) => ({
      id: integer(row.id),
      sku: text(row.sku).trim(),
      images: Array.isArray(row.images)
        ? row.images.map((image) => integer((image as { id?: unknown })?.id))
        : [],
    }));
  }

  /** Sends one batch call; its answer lists, checked for their lengths. */
  private async batch(
    site: WooCommerceSite,
    path: string,
    batch: { create?: unknown[]; update?: unknown[]; delete?: unknown[] },
    timeoutMs: number,
    signal?: AbortSignal,
  ) {
    if (
      wordpressWriteAccess(site.url, {
        get: (name) => this.config?.get<string>(name),
      }) === 'off'
    ) {
      throw new ForbiddenException(
        'Writing to WordPress is turned off here: only the live API (WORDPRESS_WRITES=on) or a .local test site may',
      );
    }
    const size =
      (batch.create?.length ?? 0) +
      (batch.update?.length ?? 0) +
      (batch.delete?.length ?? 0);
    if (size > WOOCOMMERCE_BATCH_MAX) {
      throw new Error(`A batch takes at most ${WOOCOMMERCE_BATCH_MAX} items`);
    }
    const { body } = await this.request(site, path, {
      auth: true,
      timeoutMs,
      signal,
      method: 'POST',
      body: batch,
    });
    const answer = (body ?? {}) as Record<string, unknown>;
    return (
      key: 'create' | 'update' | 'delete',
      sent: number,
      what: string,
    ) => {
      const list = Array.isArray(answer[key]) ? (answer[key] as unknown[]) : [];
      if (list.length !== sent) {
        throw new BadGatewayException(
          `WooCommerce answered ${list.length} of ${sent} ${what} ${key}s`,
        );
      }
      return list;
    };
  }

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

  /**
   * Every product (any status but trashed; or only the trashed ones), with what matching needs, and
   * how many WooCommerce said it has (fewer read: changed while reading).
   */
  async products(
    site: WooCommerceSite,
    {
      trashed = false,
      ...options
    }: WooListOptions & { trashed?: boolean } = {},
  ): Promise<WooList<WooProduct>> {
    const { rows, total } = await this.list(
      site,
      trashed
        ? '/wp-json/wc/v3/products?status=trash'
        : '/wp-json/wc/v3/products',
      'id,sku,name,status,type,slug',
      options,
    );
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        sku: text(row.sku).trim(),
        name: decodeHtml(text(row.name)).trim(),
        status: text(row.status),
        type: text(row.type),
        slug: text(row.slug),
      })),
    };
  }

  /** Every product category, and how many WooCommerce said it has. */
  async categories(
    site: WooCommerceSite,
    options: WooListOptions = {},
  ): Promise<WooList<WooCategory>> {
    const { rows, total } = await this.list(
      site,
      '/wp-json/wc/v3/products/categories',
      'id,name,parent,menu_order,slug',
      options,
    );
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        name: decodeHtml(text(row.name)).trim(),
        parent: integer(row.parent),
        menuOrder: integer(row.menu_order),
        slug: text(row.slug),
      })),
    };
  }

  /**
   * Every item of a list, read in pages of 100 by id (a few at once); an
   * item that moved between pages meanwhile is kept once. The first failure,
   * or the deadline, stops every page still being read or waiting.
   */
  private async list(
    site: WooCommerceSite,
    path: string,
    fields: string,
    { deadlineMs = LIST_DEADLINE_MS, signal }: WooListOptions = {},
  ): Promise<{
    rows: Array<Record<string, unknown> & { id: number }>;
    total: number;
  }> {
    const stop = new AbortController();
    if (signal?.aborted) stop.abort(signal.reason);
    signal?.addEventListener('abort', () => stop.abort(signal.reason), {
      once: true,
    });
    let read = 0;
    let pages = 1;
    const deadline = setTimeout(
      () =>
        stop.abort(
          new BadGatewayException(
            `Reading ${path} from WooCommerce took over ${deadlineMs / 1000} seconds (${read} of ${pages} pages read): the site is too slow to read at once`,
          ),
        ),
      deadlineMs,
    );
    const page = async (n: number) => {
      const { body, headers } = await this.request(
        site,
        `${path}${path.includes('?') ? '&' : '?'}per_page=${PAGE_SIZE}&page=${n}&orderby=id&order=asc&_fields=${fields}`,
        { auth: true, timeoutMs: LIST_TIMEOUT_MS, signal: stop.signal },
      );
      if (!Array.isArray(body)) {
        throw new BadGatewayException(
          `WooCommerce didn’t answer ${path} with a list`,
        );
      }
      read++;
      return { items: body as unknown[], headers };
    };
    try {
      return await this.readPages(path, page, stop, (n) => (pages = n));
    } finally {
      clearTimeout(deadline);
    }
  }

  private async readPages(
    path: string,
    page: (n: number) => Promise<{ items: unknown[]; headers: Headers }>,
    stop: AbortController,
    setPages: (pages: number) => void,
  ): Promise<{
    rows: Array<Record<string, unknown> & { id: number }>;
    total: number;
  }> {
    const first = await page(1);
    // Number(null) would be 0: a missing header must not read as none.
    const total = Number(first.headers.get('x-wp-total') ?? Number.NaN);
    const pages = Number(first.headers.get('x-wp-totalpages') ?? Number.NaN);
    if (
      !Number.isInteger(total) ||
      total < 0 ||
      !Number.isInteger(pages) ||
      pages < 0
    ) {
      throw new BadGatewayException(
        `WooCommerce didn’t say how many there are (${path})`,
      );
    }
    if (total > WOOCOMMERCE_LIST_MAX) {
      throw new BadGatewayException(
        `WooCommerce has ${total} of ${path}, more than ${WOOCOMMERCE_LIST_MAX} that are read`,
      );
    }
    setPages(pages);
    const results: unknown[][] = [first.items];
    let next = 2;
    const worker = async () => {
      while (next <= pages && !stop.signal.aborted) {
        const n = next++;
        try {
          results[n - 1] = (await page(n)).items;
        } catch (error) {
          // The others stop too: their requests are cut, none more start.
          stop.abort(error);
          throw error;
        }
      }
    };
    await Promise.all(Array.from({ length: PAGES_AT_ONCE }, worker));
    const byId = new Map<number, Record<string, unknown> & { id: number }>();
    for (const item of results.flat()) {
      const id = (item as { id?: unknown } | null)?.id;
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        throw new BadGatewayException(
          `WooCommerce sent an item without an id (${path})`,
        );
      }
      if (!byId.has(id)) {
        byId.set(id, item as Record<string, unknown> & { id: number });
      }
    }
    return { rows: [...byId.values()], total };
  }

  /** A list's total (WordPress's X-WP-Total), reading one item. */
  private async count(site: WooCommerceSite, path: string): Promise<number> {
    const { headers } = await this.request(
      site,
      `${path}?per_page=1&_fields=id`,
      { auth: true },
    );
    const total = Number(headers.get('x-wp-total') ?? Number.NaN);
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
    {
      auth,
      timeoutMs = TIMEOUT_MS,
      signal,
      method = 'GET',
      body: payload,
    }: {
      auth: boolean;
      timeoutMs?: number;
      signal?: AbortSignal;
      method?: 'GET' | 'POST';
      body?: unknown;
    },
  ): Promise<{ body: unknown; headers: Headers }> {
    // Over https the key pair goes as Basic auth; over http WooCommerce
    // takes only OAuth 1.0a signatures (the secret is never sent; a JSON
    // body isn't part of the signature).
    const signed = auth && site.url.startsWith('http:');
    const url = signed
      ? signOAuth(site, method, `${site.url}${path}`)
      : `${site.url}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        headers: {
          Accept: 'application/json',
          ...(payload === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
          ...(auth && !signed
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
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // Stopped from outside (the deadline, another page's failure): its
      // reason says why.
      if (signal?.aborted && signal.reason instanceof Error) {
        throw signal.reason;
      }
      throw new BadGatewayException(
        error instanceof Error && error.name === 'TimeoutError'
          ? `${site.url} didn’t answer within ${timeoutMs / 1000} seconds`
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

/** RFC 3986 encoding, as PHP's rawurlencode with ~ kept (WooCommerce's). */
const rfc3986 = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/**
 * The address with OAuth 1.0a "one-legged" parameters and signature in its
 * query, as WooCommerce checks them over http (`WC_REST_Authentication::
 * check_oauth_signature`): HMAC-SHA256 with the secret and "&" as the key,
 * over METHOD&encoded(address without query)&params, each key and value
 * encoded once, sorted by key and joined with encoded "=" and "&" (not
 * encoded again as a whole, as plain OAuth would). The nonce and the
 * timestamp make each signature good for one request within 15 minutes.
 */
export function signOAuth(
  site: WooCommerceSite,
  method: string,
  address: string,
  now = Date.now(),
): string {
  const url = new URL(address);
  const params = new URLSearchParams(url.search);
  params.set('oauth_consumer_key', site.consumerKey);
  params.set('oauth_nonce', randomBytes(16).toString('hex'));
  params.set('oauth_signature_method', 'HMAC-SHA256');
  params.set('oauth_timestamp', String(Math.floor(now / 1000)));
  const pairs = [...params]
    .map(([key, value]) => [rfc3986(key), rfc3986(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const base = [
    method.toUpperCase(),
    rfc3986(`${url.origin}${url.pathname}`),
    pairs.map(([key, value]) => `${key}%3D${value}`).join('%26'),
  ].join('&');
  params.set(
    'oauth_signature',
    createHmac('sha256', `${site.consumerSecret}&`)
      .update(base)
      .digest('base64'),
  );
  url.search = params.toString();
  return url.href;
}

/** One item of a batch answer: `{ id, … }`, or `{ id: 0, error: { message } }`. */
function batchItem(value: unknown): WooBatchItem {
  const item = (value ?? {}) as { id?: unknown; error?: unknown };
  if (item.error) {
    const said = (item.error as { message?: unknown }).message;
    return {
      error:
        typeof said === 'string' && said.trim()
          ? decodeHtml(said.replace(/<[^>]*>/g, '')).trim()
          : 'WooCommerce refused it',
    };
  }
  return typeof item.id === 'number' && Number.isInteger(item.id) && item.id > 0
    ? { id: item.id }
    : { error: 'WooCommerce answered without an id' };
}

/** A field that should be a whole number, as one (else 0). */
const integer = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) ? value : 0;

/** A field that should be text, as text (else empty). */
const text = (value: unknown) => (typeof value === 'string' ? value : '');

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
