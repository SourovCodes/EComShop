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

  it('says when the key is missing, without calling Kontor', async () => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    await expect(client({}).categories('s')).rejects.toMatchObject({
      status: 503,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('decodes KONTOR_API_KEY_BASE64, which wins over KONTOR_API_KEY', async () => {
    const fetch = answer(200, { success: true, data: [] });
    vi.stubGlobal('fetch', fetch);
    await client({
      KONTOR_API_KEY: 'plain',
      KONTOR_API_KEY_BASE64: Buffer.from('k!ß=?%5a', 'utf8').toString('base64'),
    }).categories('s');
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    const sent = (init.headers as Record<string, string>)['x-api-key'];
    expect(Buffer.from(sent, 'latin1').toString('utf8')).toBe('k!ß=?%5a');
  });

  it.each([
    ['not base64!', 'isn’t base64'],
    [Buffer.from([0xff, 0xfe, 0x41]).toString('base64'), 'doesn’t decode'],
  ])('refuses a bad KONTOR_API_KEY_BASE64 (%s)', async (encoded, message) => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    await expect(
      client({ KONTOR_API_KEY_BASE64: encoded }).categories('s'),
    ).rejects.toThrow(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says when the key didn’t read as UTF-8', async () => {
    const fetch = vi.fn<Fetch>();
    vi.stubGlobal('fetch', fetch);
    await expect(
      client({ KONTOR_API_KEY: 'f\uFFFDke' }).categories('s'),
    ).rejects.toThrow('didn’t read as UTF-8');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['two words', 'tab\tkey', 'nb\u00a0sp'])(
    'refuses a key with a space or control character (%j), without calling Kontor',
    async (key) => {
      const fetch = vi.fn<Fetch>();
      vi.stubGlobal('fetch', fetch);
      await expect(
        client({ KONTOR_API_KEY: key }).categories('s'),
      ).rejects.toThrow('a space or a control character');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('sends a key with other characters as UTF-8, like curl', async () => {
    const fetch = answer(200, { success: true, data: [] });
    vi.stubGlobal('fetch', fetch);
    await client({ KONTOR_API_KEY: 'fä€ke' }).categories('s');
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    const sent = (init.headers as Record<string, string>)['x-api-key'];
    expect(Buffer.from(sent, 'latin1')).toEqual(Buffer.from('fä€ke', 'utf8'));
  });

  it('trims the key and shows what Kontor said', async () => {
    const fetch = vi.fn<Fetch>(
      async () => new Response('<h1>Bad   Request</h1>', { status: 400 }),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(
      client({ KONTOR_API_KEY: ' key \n' }).categories('s'),
    ).rejects.toThrow('unexpected shape (HTTP 400): Bad Request');
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({ 'x-api-key': 'key' });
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
