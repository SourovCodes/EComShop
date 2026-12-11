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
