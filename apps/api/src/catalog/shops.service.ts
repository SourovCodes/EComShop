import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type {
  Shop,
  ShopInputData,
  ShopListQueryData,
  ShopPage,
} from '@ecomshop/shared';
import { and, asc, count, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { shops, type ShopRow } from '../db/schema.js';
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from './db-errors.js';

@Injectable()
export class ShopsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** One page of the shops list, searched and filtered, by name. */
  async list(query: ShopListQueryData): Promise<ShopPage> {
    const where = listFilter(query);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(shops)
        .where(where)
        // Numbers by value, Ä with A (migration 0008); ties by id, so
        // pages neither repeat nor skip a shop.
        .orderBy(sql`${shops.name} collate "natural_de"`, asc(shops.id))
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(shops).where(where),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map(toShop),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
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

function listFilter(query: ShopListQueryData): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (query.q) {
    // The name or the domain contains the text, ignoring case.
    const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      or(ilike(shops.name, pattern), ilike(shops.domain, pattern)),
    );
  }
  if (query.type !== 'all') conditions.push(eq(shops.type, query.type));
  return and(...conditions);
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
  };
}
