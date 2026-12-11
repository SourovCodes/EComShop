import { Controller, Get, Query } from '@nestjs/common';
import type { KontorShopList } from '@ecomshop/shared';
import { KontorShopsService } from './kontor-shops.service.js';

/** Kontor's shops, to link ours to. Admin only: the global guard. */
@Controller('kontor/shops')
export class KontorShopsController {
  constructor(private readonly shops: KontorShopsService) {}

  /** Kontor's shops by name (kept an hour; `?refresh=true` reads again). */
  @Get()
  list(@Query('refresh') refresh?: string): Promise<KontorShopList> {
    return this.shops.list(refresh === 'true');
  }
}
