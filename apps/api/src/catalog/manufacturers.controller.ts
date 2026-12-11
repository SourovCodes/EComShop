import { Controller, Get } from '@nestjs/common';
import type { Manufacturer } from '@ecomshop/shared';
import { ManufacturersService } from './manufacturers.service.js';

/**
 * Manufacturers, from Kontor (the CRM). Read only: no create, edit or
 * delete; POST /kontor/manufacturers/sync changes them. Admin only.
 */
@Controller('manufacturers')
export class ManufacturersController {
  constructor(private readonly manufacturers: ManufacturersService) {}

  /** Every manufacturer by name, with how many products have it. */
  @Get()
  list(): Promise<Manufacturer[]> {
    return this.manufacturers.list();
  }
}
