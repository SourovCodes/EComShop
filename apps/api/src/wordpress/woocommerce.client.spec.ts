import { BadGatewayException } from '@nestjs/common';
import { WooCommerceClient } from './woocommerce.client.js';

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
