import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KontorClient } from './kontor.client.js';

const client = (env: Record<string, string> = { KONTOR_API_KEY: 'key' }) =>
  new KontorClient({
    get: (name: string) => env[name],
  } as unknown as ConfigService);

type Fetch = typeof globalThis.fetch;

const answer = (status: number, body: unknown) =>
  vi.fn<Fetch>(async () => Response.json(body, { status }));

afterEach(() => vi.unstubAllGlobals());

describe('KontorClient.categories', () => {
  it('asks for the shop’s categories and decodes them', async () => {
    const fetch = answer(200, {
      success: true,
      data: [
        { Katid: 'A', Katidparent: '', Katname: 'Spiele &amp; Puzzle ' },
        { Katid: ' wc-2 ', Katidparent: 'A ', Katname: 'Moji' },
        { Katid: 'B', Katidparent: '  ', Katname: 'Top' },
      ],
    });
    vi.stubGlobal('fetch', fetch);
    expect(await client().categories('shop-1')).toEqual([
      { id: 'A', parentId: null, name: 'Spiele & Puzzle' },
      { id: 'wc-2', parentId: 'A', name: 'Moji' },
      { id: 'B', parentId: null, name: 'Top' },
    ]);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://sp3api.kontor-crm.de/api/v1/kontor/search');
    expect(init.headers).toMatchObject({ 'x-api-key': 'key' });
    expect(JSON.parse(init.body as string)).toEqual({
      entity: 'categories',
      filter: { shopid: 'shop-1' },
    });
  });

  it('sends a key with characters that aren’t ASCII as UTF-8, like curl', async () => {
    const fetch = answer(200, { success: true, data: [] });
    vi.stubGlobal('fetch', fetch);
    // ß: once sent as one wrong byte; €: once made fetch throw.
    await client({ KONTOR_API_KEY: 'k!ß=?%5a€' }).categories('s');
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    const sent = (init.headers as Record<string, string>)['x-api-key'];
    expect(Buffer.from(sent, 'latin1')).toEqual(
      Buffer.from('k!ß=?%5a€', 'utf8'),
    );
  });

  it('says when the key is missing, without calling Kontor', async () => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    await expect(client({}).categories('s')).rejects.toMatchObject({
      status: 503,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [
      answer(401, { success: false, message: 'Ungültiger API-Key' }),
      'Kontor refused the API key',
    ],
    [answer(500, { success: false, message: 'Boom' }), 'Kontor answered: Boom'],
    [answer(200, { success: false }), 'Kontor answered: HTTP 200'],
    [answer(200, 'not json object'), 'unexpected shape'],
    [answer(200, { success: true, data: [{ Katname: 'x' }] }), 'row 1'],
    [
      vi.fn<Fetch>(async () => {
        throw new TypeError('fetch failed');
      }),
      'Couldn’t reach Kontor',
    ],
    [
      vi.fn<Fetch>(async () => {
        throw new DOMException('timed out', 'TimeoutError');
      }),
      'didn’t answer within 15 seconds',
    ],
  ])('turns a failure into a clear 502 (%#)', async (fetch, message) => {
    vi.stubGlobal('fetch', fetch);
    const error = await client()
      .categories('s')
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502 });
    expect((error as Error).message).toContain(message);
  });
});

describe('KontorClient.shops', () => {
  it('asks for the shops and sorts them by name', async () => {
    const fetch = answer(200, {
      success: true,
      data: [
        { Shopid: 'b ', Name: 'Tigerbox' },
        { Shopid: 'a', Name: 'Ärmel &amp; Co' },
        { Shopid: 'c', Name: 'Shop 10' },
        { Shopid: 'd', Name: 'Shop 9' },
      ],
    });
    vi.stubGlobal('fetch', fetch);
    expect(await client().shops()).toEqual([
      { id: 'a', name: 'Ärmel & Co' },
      { id: 'd', name: 'Shop 9' },
      { id: 'c', name: 'Shop 10' },
      { id: 'b', name: 'Tigerbox' },
    ]);
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ entity: 'shops' });
  });

  it('keeps the first of shops with the same ID', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, {
        success: true,
        data: [
          { Shopid: 'abc', Name: 'First' },
          { Shopid: 'ABC ', Name: 'Again' },
        ],
      }),
    );
    expect(await client().shops()).toEqual([{ id: 'abc', name: 'First' }]);
  });

  it('refuses a shop in an unexpected shape', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, {
        success: true,
        data: [{ Shopid: 'a', Name: 'A' }, { Name: 'B' }],
      }),
    );
    await expect(client().shops()).rejects.toThrow(
      'Kontor sent a shop in an unexpected shape (row 2)',
    );
  });
});

describe('KontorClient.manufacturers', () => {
  it('asks for manufacturers, trimming ids and names', async () => {
    const fetch = answer(200, {
      success: true,
      data: [
        { Herstellerid: '075', Hersteller: 'Die Spiegelburg' },
        { Herstellerid: ' 41 ', Hersteller: 'Pöppel ' },
        { Herstellerid: '94', Hersteller: 'Rose &amp; Romeo' },
        { Herstellerid: '5', Hersteller: null },
      ],
    });
    vi.stubGlobal('fetch', fetch);
    expect(await client().manufacturers()).toEqual([
      { id: '075', name: 'Die Spiegelburg' },
      { id: '41', name: 'Pöppel' },
      { id: '94', name: 'Rose & Romeo' },
      { id: '5', name: '' },
    ]);
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ entity: 'manufacturer' });
  });

  it('refuses a manufacturer without an id', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, { success: true, data: [{ Hersteller: 'Nameless' }] }),
    );
    await expect(client().manufacturers()).rejects.toThrow(
      'Kontor sent a manufacturer in an unexpected shape (row 1)',
    );
  });
});

describe('KontorClient.products', () => {
  const row = {
    Artnr: ' abel-AB12 ',
    Artean: '8945005491168',
    Herstellerid: '104',
    Mpn: 'AB12',
    Bez1: 'Abel blocks 12 ',
    Shoptitel: '',
    Kurztext: '<P>Kurz</P>',
    Langtext: null,
    price_b2c: 77.9,
    price_b2b: 0,
    price_edu: null,
    Ws_aktiv: true,
    Lagerbestand: 26,
    Verkaufsmenge: 6,
    Verkaufsmenge_staffel: null,
    MainImageURL: 'abel-AB12_001.jpg',
    ImageURL_1: 'abel-AB12_002.jpg',
    ImageURL_2: null,
    Categories: 'ed36,D444, ,ed36',
    Updatedatum: '2026-07-02T16:22:19.333',
  };

  it('reads an article: title fallback, rappen, 0 as not set, images, categories', async () => {
    const fetch = answer(200, {
      success: true,
      meta: { durationMs: 10, rowCount: 2, totalCount: 5004 },
      data: [row, { Artnr: ' ' }],
    });
    vi.stubGlobal('fetch', fetch);
    const page = await client().products({
      shopType: 'B2B',
      skip: 10,
      take: 2,
      updateFrom: '2026-01-01T00:00:00',
    });
    expect(JSON.parse(fetch.mock.calls[0][1]!.body as string)).toEqual({
      entity: 'products',
      paging: { skip: 10, take: 2 },
      filter: { shoptype: 'B2B', updatefrom: '2026-01-01T00:00:00' },
    });
    expect(page.rows).toBe(2);
    expect(page.totalCount).toBe(5004);
    expect(page.problems).toEqual([
      'Kontor sent an article without an article number (B2B, row 12)',
    ]);
    expect(page.products).toEqual([
      {
        sku: 'abel-AB12',
        title: 'Abel blocks 12',
        shortDescription: '<P>Kurz</P>',
        longDescription: '',
        prices: { b2c: 7790, b2b: null, edu: null },
        stock: 26,
        active: true,
        ean: '8945005491168',
        mpn: 'AB12',
        manufacturerKontorId: '104',
        minQuantity: 6,
        quantityStep: null,
        categoryIds: ['ed36', 'D444'],
        images: ['abel-AB12_001.jpg', 'abel-AB12_002.jpg'],
        updatedAt: '2026-07-02T16:22:19.333',
      },
    ]);
  });
});

describe('KontorClient.replaceCategories', () => {
  const tree = [{ katid: 'K1', katidparent: '', katname: 'Top' }];
  const live = {
    KONTOR_API_KEY: 'key',
    NODE_ENV: 'production',
    KONTOR_WRITES: 'on',
  };

  it('replaces the shop’s tree through the upsert API', async () => {
    const fetch = answer(200, {
      success: true,
      data: [{ Column1: 'shop-1', Column2: true }],
    });
    vi.stubGlobal('fetch', fetch);
    await client(live).replaceCategories('shop-1', tree);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://sp3api.kontor-crm.de/api/v1/kontor/upsert');
    expect(JSON.parse(init.body as string)).toEqual({
      name: 'categories',
      meta: { userId: 'ecomshop' },
      params: { shopid: 'shop-1', overwrite_all: true, categories: tree },
    });
  });

  it('never writes without production and KONTOR_WRITES=on', async () => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    const envs: Record<string, string>[] = [
      { KONTOR_API_KEY: 'key' },
      { KONTOR_API_KEY: 'key', NODE_ENV: 'development', KONTOR_WRITES: 'on' },
      { KONTOR_API_KEY: 'key', NODE_ENV: 'test', KONTOR_WRITES: 'on' },
      // A local Docker run: production, but the switch isn't set.
      { KONTOR_API_KEY: 'key', NODE_ENV: 'production' },
      { KONTOR_API_KEY: 'key', NODE_ENV: 'production', KONTOR_WRITES: 'yes' },
    ];
    for (const env of envs) {
      expect(client(env).canWrite()).toBe(false);
      await expect(
        client(env).replaceCategories('shop-1', tree),
      ).rejects.toMatchObject({ status: 403 });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never sends an empty list', async () => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    await expect(
      client(live).replaceCategories('shop-1', []),
    ).rejects.toMatchObject({ status: 502 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says Kontor may have taken it only when Kontor didn’t answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<Fetch>(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    await expect(
      client(live).replaceCategories('shop-1', tree),
    ).rejects.toThrow(
      'Couldn’t reach Kontor. Kontor may have taken part of it',
    );
    vi.stubGlobal('fetch', answer(401, { success: false }));
    const refused = client(live).replaceCategories('shop-1', tree);
    await expect(refused).rejects.toThrow('Kontor refused the API key');
    await expect(refused).rejects.not.toThrow('may have taken');
  });

  it('reports Kontor refusing it', async () => {
    vi.stubGlobal(
      'fetch',
      answer(400, { success: false, message: 'Bad category' }),
    );
    await expect(
      client(live).replaceCategories('shop-1', tree),
    ).rejects.toThrow('Kontor answered: Bad category');
  });
});

describe('KontorClient.categoriesAsSent', () => {
  it('keeps each row as Kontor sent it', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, {
        success: true,
        data: [{ Katid: ' A ', Katidparent: null, Katname: 'X &amp; Y' }],
      }),
    );
    expect(await client().categoriesAsSent('s')).toEqual([
      {
        id: 'A',
        parentId: null,
        name: 'X & Y',
        sent: { id: ' A ', parentId: '', name: 'X &amp; Y' },
      },
    ]);
  });
});
