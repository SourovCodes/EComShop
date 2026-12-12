import { BadGatewayException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { signOAuth, WooCommerceClient } from './woocommerce.client.js';

const site = {
  url: 'https://shop.example.ch',
  consumerKey: 'ck_key',
  consumerSecret: 'cs_secret',
};

const json = (
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
) =>
  new Response(JSON.stringify(body), {
    status: init.status,
    headers: { 'content-type': 'application/json', ...init.headers },
  });

/** A fetch call's address, whatever form it came in. */
const href = (input: string | URL | Request) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

/** Answers each request by its path (the part after the site's address). */
function serve(routes: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(href(input));
    const route = routes[url.pathname];
    if (!route) throw new Error(`unexpected request: ${url.href}`);
    return route();
  });
}

const index =
  (namespaces = ['wp/v2', 'wc/v3']) =>
  () =>
    json({ name: 'Bücher &amp; Co', namespaces });
const total = (n: number) => () =>
  json([{ id: 1 }], { headers: { 'x-wp-total': String(n) } });

describe('WooCommerceClient.test', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the site’s name and counts, sending the key only to WooCommerce', async () => {
    const fetch = serve({
      '/wp-json/': index(),
      '/wp-json/wc/v3/products': total(1234),
      '/wp-json/wc/v3/products/categories': total(56),
    });
    await expect(new WooCommerceClient().test(site)).resolves.toEqual({
      siteName: 'Bücher & Co',
      products: 1234,
      categories: 56,
    });
    const calls = fetch.mock.calls.map(([input, init]) => ({
      url: href(input),
      auth: (init?.headers as Record<string, string> | undefined)
        ?.Authorization,
      redirect: init?.redirect,
    }));
    expect(calls).toContainEqual({
      url: 'https://shop.example.ch/wp-json/',
      auth: undefined,
      redirect: 'manual',
    });
    expect(calls).toContainEqual({
      url: 'https://shop.example.ch/wp-json/wc/v3/products?per_page=1&_fields=id',
      auth: `Basic ${Buffer.from('ck_key:cs_secret').toString('base64')}`,
      redirect: 'manual',
    });
  });

  it.each([
    [
      'no WooCommerce',
      { '/wp-json/': index(['wp/v2']) },
      'no WooCommerce REST API',
    ],
    [
      'not WordPress',
      { '/wp-json/': () => json({ hello: 'world' }) },
      'not like a WordPress site',
    ],
    [
      'no REST API',
      { '/wp-json/': () => json({ code: 'rest_no_route' }, { status: 404 }) },
      'No WordPress REST API',
    ],
    [
      'an HTML page',
      { '/wp-json/': () => new Response('<html></html>') },
      'didn’t answer with JSON',
    ],
    [
      'a redirect',
      {
        '/wp-json/': () =>
          new Response(null, {
            status: 301,
            headers: { location: 'https://www.example.ch/wp-json/' },
          }),
      },
      'redirects to https://www.example.ch: save that address instead',
    ],
    [
      'a refused key',
      {
        '/wp-json/': index(),
        '/wp-json/wc/v3/products': () =>
          json(
            { message: 'Sorry, you cannot list resources.' },
            { status: 401 },
          ),
        '/wp-json/wc/v3/products/categories': total(1),
      },
      'WooCommerce refused the key (HTTP 401) (Sorry, you cannot list resources.)',
    ],
  ])('explains %s (502)', async (_case, routes, message) => {
    serve(routes);
    const error = await new WooCommerceClient().test(site).catch((e) => e);
    expect(error).toBeInstanceOf(BadGatewayException);
    expect((error as Error).message).toContain(message);
  });

  it('says when the site can’t be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError('fetch failed'),
    );
    await expect(new WooCommerceClient().test(site)).rejects.toThrow(
      'Couldn’t reach https://shop.example.ch',
    );
  });
});

describe('WooCommerceClient lists', () => {
  afterEach(() => vi.restoreAllMocks());

  /** 250 products in pages of 100, the last moved to page 3 meanwhile too. */
  const products = Array.from({ length: 250 }, (_, n) => ({
    id: n + 1,
    sku: n === 0 ? null : ` S-${n + 1} `,
    name: `Shirt &amp; Tie ${n + 1}`,
    status: 'publish',
    type: 'simple',
  }));

  it('reads every page by id, and keeps an item once', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        const url = new URL(href(input));
        const page = Number(url.searchParams.get('page'));
        const items = products.slice((page - 1) * 100, page * 100);
        // An item seen twice (moved between pages while reading).
        if (page === 3) items.push(products[99]);
        return json(items, {
          headers: { 'x-wp-total': '250', 'x-wp-totalpages': '3' },
        });
      });
    const { items: read, total } = await new WooCommerceClient().products(site);
    expect(total).toBe(250);
    expect(read).toHaveLength(250);
    expect(read[0]).toEqual({
      id: 1,
      sku: '',
      name: 'Shirt & Tie 1',
      status: 'publish',
      type: 'simple',
      slug: '',
    });
    expect(read[1].sku).toBe('S-2');
    const first = new URL(href(fetch.mock.calls[0][0]));
    expect(first.pathname).toBe('/wp-json/wc/v3/products');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      per_page: '100',
      page: '1',
      orderby: 'id',
      order: 'asc',
      _fields: 'id,sku,name,status,type,slug',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('reads categories with their parents', async () => {
    serve({
      '/wp-json/wc/v3/products/categories': () =>
        json(
          [
            { id: 1, name: 'Bücher', parent: 0, menu_order: 2, slug: 'b' },
            { id: 2, name: 'Romane &amp; Krimis', parent: 1, slug: 'r' },
          ],
          { headers: { 'x-wp-total': '2', 'x-wp-totalpages': '1' } },
        ),
    });
    await expect(new WooCommerceClient().categories(site)).resolves.toEqual({
      total: 2,
      items: [
        { id: 1, name: 'Bücher', parent: 0, menuOrder: 2, slug: 'b' },
        { id: 2, name: 'Romane & Krimis', parent: 1, menuOrder: 0, slug: 'r' },
      ],
    });
  });

  it.each([
    ['no totals', {}, 'didn’t say how many there are'],
    [
      'too many',
      { 'x-wp-total': '50001', 'x-wp-totalpages': '501' },
      'more than 50000 that are read',
    ],
  ])('refuses a list with %s (502)', async (_case, headers, message) => {
    serve({ '/wp-json/wc/v3/products': () => json([], { headers }) });
    await expect(new WooCommerceClient().products(site)).rejects.toThrow(
      message,
    );
  });

  it('stops reading every page once one fails', async () => {
    const asked: number[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const n = Number(new URL(href(input)).searchParams.get('page'));
      asked.push(n);
      if (n === 2) return json({ message: 'boom' }, { status: 500 });
      // The others take a while, and end when their request is cut.
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, n === 1 ? 0 : 50);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
      return json([{ id: n }], {
        headers: { 'x-wp-total': '5000', 'x-wp-totalpages': '50' },
      });
    });
    await expect(new WooCommerceClient().products(site)).rejects.toThrow(
      'answered HTTP 500',
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    // Page 1, then the first four at once; none after the failure.
    expect(asked.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives up with a clear message past the deadline', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            );
          }),
      );
      const reading = new WooCommerceClient().products(site);
      const caught = reading.catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(80_000);
      const error = await caught;
      expect(error).toBeInstanceOf(BadGatewayException);
      expect((error as Error).message).toContain(
        'took over 80 seconds (0 of 1 pages read)',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses items without an id (502)', async () => {
    serve({
      '/wp-json/wc/v3/products': () =>
        json([{ sku: 'X' }], {
          headers: { 'x-wp-total': '1', 'x-wp-totalpages': '1' },
        }),
    });
    await expect(new WooCommerceClient().products(site)).rejects.toThrow(
      'without an id',
    );
  });
});

describe('WooCommerceClient over http (OAuth 1.0a)', () => {
  afterEach(() => vi.restoreAllMocks());

  const plain = { ...site, url: 'http://shop.example.ch' };

  it('signs as WooCommerce checks it: params encoded once, sorted', () => {
    const signed = new URL(
      signOAuth(
        plain,
        'GET',
        'http://shop.example.ch/wp-json/wc/v3/products?per_page=1&_fields=id,sku',
        1_700_000_000_000,
      ),
    );
    const params = Object.fromEntries(signed.searchParams);
    expect(params).toMatchObject({
      per_page: '1',
      _fields: 'id,sku',
      oauth_consumer_key: 'ck_key',
      oauth_signature_method: 'HMAC-SHA256',
      oauth_timestamp: '1700000000',
    });
    expect(params.oauth_nonce).toMatch(/^[0-9a-f]{32}$/);
    // The string WooCommerce builds and signs (WC_REST_Authentication).
    const base =
      'GET&http%3A%2F%2Fshop.example.ch%2Fwp-json%2Fwc%2Fv3%2Fproducts&' +
      [
        '_fields%3Did%2Csku',
        'oauth_consumer_key%3Dck_key',
        `oauth_nonce%3D${params.oauth_nonce}`,
        'oauth_signature_method%3DHMAC-SHA256',
        'oauth_timestamp%3D1700000000',
        'per_page%3D1',
      ].join('%26');
    expect(params.oauth_signature).toBe(
      createHmac('sha256', 'cs_secret&').update(base).digest('base64'),
    );
  });

  it('sends no key in the clear: no Basic auth, a signature instead', async () => {
    const fetch = serve({
      '/wp-json/': index(),
      '/wp-json/wc/v3/products': total(3),
      '/wp-json/wc/v3/products/categories': total(2),
    });
    await expect(new WooCommerceClient().test(plain)).resolves.toMatchObject({
      products: 3,
      categories: 2,
    });
    for (const [input, init] of fetch.mock.calls) {
      const url = new URL(href(input));
      expect(
        (init?.headers as Record<string, string> | undefined)?.Authorization,
      ).toBeUndefined();
      expect(url.href).not.toContain('cs_secret');
      expect(url.searchParams.has('oauth_signature')).toBe(
        url.pathname !== '/wp-json/',
      );
    }
  });
});

describe('WooCommerceClient.batchCategories', () => {
  afterEach(() => vi.restoreAllMocks());

  const config = (values: Record<string, string>) =>
    ({ get: (name: string) => values[name] }) as unknown as ConfigService;
  const local = { ...site, url: 'https://shop.local' };

  it('refuses a real site unless this is the live API (403)', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    await expect(
      new WooCommerceClient(config({})).batchCategories(site, { delete: [1] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('posts the batch as JSON and reads each item’s answer', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        create: [
          { id: 7, name: 'A' },
          {
            id: 0,
            error: { message: 'A term with the name &amp; parent exists.' },
          },
        ],
        update: [],
        delete: [{ id: 3 }],
      }),
    );
    const outcome = await new WooCommerceClient(
      config({ NODE_ENV: 'production', WORDPRESS_WRITES: 'on' }),
    ).batchCategories(site, {
      create: [{ name: 'A', parent: 0 }, { name: 'B' }],
      delete: [3],
    });
    expect(outcome).toEqual({
      create: [{ id: 7 }, { error: 'A term with the name & parent exists.' }],
      update: [],
      delete: [{ id: 3 }],
    });
    const [input, init] = fetch.mock.calls[0];
    expect(href(input)).toBe(
      'https://shop.example.ch/wp-json/wc/v3/products/categories/batch',
    );
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      create: [{ name: 'A', parent: 0 }, { name: 'B' }],
      delete: [3],
    });
  });

  it('takes a .local test site without WORDPRESS_WRITES', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ create: [], update: [], delete: [{ id: 1 }] }),
    );
    await expect(
      new WooCommerceClient(config({})).batchCategories(local, { delete: [1] }),
    ).resolves.toMatchObject({ delete: [{ id: 1 }] });
  });

  it('refuses an answer that doesn’t match the batch (502)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ create: [] }));
    await expect(
      new WooCommerceClient(config({})).batchCategories(local, {
        create: [{ name: 'A' }],
      }),
    ).rejects.toThrow('answered 0 of 1 category creates');
  });
});

describe('WooCommerceClient product helpers', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the tax setting, null when taxes are off or it can’t be read', async () => {
    const setting = (taxes: string, included: string) =>
      serve({
        '/wp-json/wc/v3/settings/general/woocommerce_calc_taxes': () =>
          json({ value: taxes }),
        '/wp-json/wc/v3/settings/tax/woocommerce_prices_include_tax': () =>
          json({ value: included }),
      });
    const client = new WooCommerceClient();
    setting('yes', 'yes');
    await expect(client.pricesIncludeTax(site)).resolves.toBe(true);
    vi.restoreAllMocks();
    setting('yes', 'no');
    await expect(client.pricesIncludeTax(site)).resolves.toBe(false);
    vi.restoreAllMocks();
    setting('no', 'no');
    await expect(client.pricesIncludeTax(site)).resolves.toBeNull();
    vi.restoreAllMocks();
    serve({});
    await expect(client.pricesIncludeTax(site)).resolves.toBeNull();
  });

  it('finds products by SKU with their pictures’ media ids', async () => {
    const fetch = serve({
      '/wp-json/wc/v3/products': () =>
        json([{ id: 4, sku: 'A-1', images: [{ id: 9 }, { id: 10 }] }]),
    });
    await expect(
      new WooCommerceClient().productsBySku(site, ['A-1', 'B 2']),
    ).resolves.toEqual([{ id: 4, sku: 'A-1', images: [9, 10] }]);
    const url = new URL(href(fetch.mock.calls[0][0]));
    expect(url.searchParams.get('sku')).toBe('A-1,B 2');
  });

  it('stops reading a list when told to, with the reason given', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    const stop = new AbortController();
    const reading = new WooCommerceClient().products(site, {
      signal: stop.signal,
    });
    const reason = new Error('Stop pressed');
    stop.abort(reason);
    let error: unknown;
    try {
      await reading;
    } catch (failure) {
      error = failure;
    }
    expect(error).toBe(reason);
  });
});
