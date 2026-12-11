import { BadGatewayException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KontorClient } from './kontor.client.js';
import {
  KONTOR_SHOPS_TTL_MS,
  KontorShopsService,
} from './kontor-shops.service.js';

const setup = () => {
  const shops = vi.fn<KontorClient['shops']>();
  const service = new KontorShopsService({ shops } as unknown as KontorClient);
  return { shops, service };
};

afterEach(() => vi.useRealTimers());

describe('KontorShopsService', () => {
  it('keeps the list for an hour, then reads it again', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-11T10:00:00Z') });
    const { shops, service } = setup();
    shops.mockResolvedValueOnce([{ id: 'a', name: 'A' }]);
    shops.mockResolvedValueOnce([{ id: 'b', name: 'B' }]);

    const first = await service.list();
    expect(first).toEqual({
      shops: [{ id: 'a', name: 'A' }],
      fetchedAt: '2026-12-11T10:00:00.000Z',
    });
    vi.advanceTimersByTime(KONTOR_SHOPS_TTL_MS - 1);
    expect(await service.list()).toBe(first);
    expect(shops).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect((await service.list()).shops).toEqual([{ id: 'b', name: 'B' }]);
    expect(shops).toHaveBeenCalledTimes(2);
  });

  it('reads again when asked to refresh', async () => {
    const { shops, service } = setup();
    shops.mockResolvedValue([]);
    await service.list();
    await service.list(true);
    expect(shops).toHaveBeenCalledTimes(2);
  });

  it('shares one read between requests that come meanwhile', async () => {
    const { shops, service } = setup();
    let finish!: (value: { id: string; name: string }[]) => void;
    shops.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const both = Promise.all([service.list(), service.list(true)]);
    finish([{ id: 'a', name: 'A' }]);
    const [one, two] = await both;
    expect(one).toBe(two);
    expect(shops).toHaveBeenCalledTimes(1);
  });

  it('doesn’t keep a failure', async () => {
    const { shops, service } = setup();
    shops.mockRejectedValueOnce(new BadGatewayException('Kontor is down'));
    shops.mockResolvedValueOnce([{ id: 'a', name: 'A' }]);
    await expect(service.list()).rejects.toThrow('Kontor is down');
    expect((await service.list()).shops).toEqual([{ id: 'a', name: 'A' }]);
  });
});
