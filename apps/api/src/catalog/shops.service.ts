import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Shop, ShopInputData } from '@ecomshop/shared';
import { asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { shops, type ShopRow } from '../db/schema.js';
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from './db-errors.js';

@Injectable()
export class ShopsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** Active shops, or only archived ones; by name. */
  async list(archived = false): Promise<Shop[]> {
    const rows = await this.db
      .select()
      .from(shops)
      .where(archived ? isNotNull(shops.archivedAt) : isNull(shops.archivedAt))
      .orderBy(asc(shops.name));
    return rows.map(toShop);
  }

  async get(id: string): Promise<Shop> {
    const [row] = await this.db.select().from(shops).where(eq(shops.id, id));
    if (!row) throw notFound();
    return toShop(row);
  }

  async create(input: ShopInputData): Promise<Shop> {
    const [row] = await this.write(() =>
      this.db.insert(shops).values(input).returning(),
    );
    return toShop(row);
  }

  async update(id: string, input: ShopInputData): Promise<Shop> {
    const [row] = await this.write(() =>
      this.db.update(shops).set(input).where(eq(shops.id, id)).returning(),
    );
    if (!row) throw notFound();
    return toShop(row);
  }

  /** Hides the shop; its products keep their link to it. Repeating is fine. */
  async archive(id: string): Promise<Shop> {
    const [row] = await this.db
      .update(shops)
      .set({ archivedAt: sql`coalesce(${shops.archivedAt}, now())` })
      .where(eq(shops.id, id))
      .returning();
    if (!row) throw notFound();
    return toShop(row);
  }

  /** Makes the shop active again, unless another shop took its domain. */
  async restore(id: string): Promise<Shop> {
    const [row] = await this.write(() =>
      this.db
        .update(shops)
        .set({ archivedAt: null })
        .where(eq(shops.id, id))
        .returning(),
    );
    if (!row) throw notFound();
    return toShop(row);
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      if (
        pgErrorCode(error) === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'shops_domain_key'
      ) {
        throw new ConflictException('Another shop already uses this domain');
      }
      throw error;
    }
  }
}

function notFound() {
  return new NotFoundException('Shop not found');
}

function toShop(row: ShopRow): Shop {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    domain: row.domain,
    paymentMethods: row.paymentMethods,
    headerVariant: row.headerVariant,
    footerVariant: row.footerVariant,
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}
