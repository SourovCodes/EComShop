import { Injectable } from '@nestjs/common';
import type { KontorShopList } from '@ecomshop/shared';
import { KontorClient } from './kontor.client.js';

/** Kontor's shops change rarely: read them at most once in this long. */
export const KONTOR_SHOPS_TTL_MS = 60 * 60 * 1000;

/**
 * Kontor's list of shops, kept in memory for an hour. Requests that come
 * while it is being read share that read; a failed read isn't kept, so the
 * next request asks Kontor again.
 */
@Injectable()
export class KontorShopsService {
  private kept: { list: KontorShopList; at: number } | null = null;
  private reading: Promise<KontorShopList> | null = null;

  constructor(private readonly kontor: KontorClient) {}

  /** The list, read from Kontor when older than an hour or when asked. */
  list(refresh = false): Promise<KontorShopList> {
    if (
      !refresh &&
      this.kept &&
      Date.now() - this.kept.at < KONTOR_SHOPS_TTL_MS
    ) {
      return Promise.resolve(this.kept.list);
    }
    this.reading ??= this.read().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  private async read(): Promise<KontorShopList> {
    const shops = await this.kontor.shops();
    const at = Date.now();
    const list = { shops, fetchedAt: new Date(at).toISOString() };
    this.kept = { list, at };
    return list;
  }
}
