import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { KontorShopList } from '@ecomshop/shared';
import { KontorShopsService } from './kontor-shops.service.js';
import { AccessPolicy } from '../auth/access.policy.js';

/** Kontor's shops, to link ours to. Admin only: the global guard. */
@Controller('kontor/shops')
@Can(AccessPolicy, 'signedIn')
export class KontorShopsController {
  constructor(private readonly shops: KontorShopsService) {}

  /** Kontor's shops by name (kept an hour; `?refresh=true` reads again). */
  @Get()
  list(@Query('refresh') refresh?: string): Promise<KontorShopList> {
    return this.shops.list(refresh === 'true');
  }
}
