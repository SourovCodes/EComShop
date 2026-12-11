import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Manufacturer } from '@ecomshop/shared';
import { asc, count, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { manufacturers, products } from '../db/schema.js';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Every manufacturer with how many products have it, by name (numbers by
 * value, Ä with A). Read by the list and by the Kontor sync.
 */
export async function listManufacturers(db: Db | Tx): Promise<Manufacturer[]> {
  return db
    .select({
      id: manufacturers.id,
      kontorId: manufacturers.kontorId,
      name: manufacturers.name,
      inKontor: manufacturers.inKontor,
      productCount: count(products.id),
    })
    .from(manufacturers)
    .leftJoin(products, eq(products.manufacturerId, manufacturers.id))
    .groupBy(manufacturers.id)
    .orderBy(
      asc(sql`${manufacturers.name} collate "natural_de"`),
      asc(manufacturers.kontorId),
    );
}

/** Manufacturers: read only here; the Kontor sync writes them. */
@Injectable()
export class ManufacturersService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  list(): Promise<Manufacturer[]> {
    return listManufacturers(this.db);
  }
}
