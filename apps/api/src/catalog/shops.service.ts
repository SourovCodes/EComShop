import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  displayDomain,
  type Shop,
  type ShopInputData,
  type ShopListQueryData,
  type ShopPage,
} from '@ecomshop/shared';
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { shops, type ShopRow } from '../db/schema.js';
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from './db-errors.js';

@Injectable()
export class ShopsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ShopsService.name);

  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.fillDomainDisplay();
    } catch (error) {
      // The API still serves health checks; search waits for the database.
      this.logger.error(
        `Could not fill in shop domains for search: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Fills in `domainDisplay` for shops saved without it (the seed). */
  async fillDomainDisplay(): Promise<void> {
    const rows = await this.db
      .select({ id: shops.id, domain: shops.domain })
      .from(shops)
      .where(and(isNull(shops.domainDisplay), isNotNull(shops.domain)));
    for (const row of rows) {
      await this.db
        .update(shops)
        .set({ domainDisplay: displayDomain(row.domain) })
        .where(eq(shops.id, row.id));
    }
  }

  /**
   * One page of the shops list, searched and filtered, by name; only the
   * shops in `onlyIds` when given (a shop manager's).
   */
  async list(
    query: ShopListQueryData,
    onlyIds: string[] | null = null,
  ): Promise<ShopPage> {
    const where =
      onlyIds === null
        ? listFilter(query)
        : and(
            listFilter(query),
            onlyIds.length > 0 ? inArray(shops.id, onlyIds) : sql`false`,
          );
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
      this.db.insert(shops).values(toColumns(input)).returning(),
    );
    return toShop(row);
  }

  /**
   * Replaces every field. With `kontorShopLocked` (a shop manager), the
   * Kontor shop and the short name must stay as they are (403 otherwise).
   */
  async update(
    id: string,
    input: ShopInputData,
    { kontorShopLocked = false }: { kontorShopLocked?: boolean } = {},
  ): Promise<Shop> {
    // Checked in the update itself, so an admin's change made meanwhile
    // can't be written over with the old Kontor shop.
    const kontorShopKept = kontorShopLocked
      ? sql`lower(coalesce(${shops.kontorShopId}, '')) = lower(${input.kontorShopId ?? ''}) and coalesce(${shops.key}, '') = ${input.key ?? ''}`
      : undefined;
    const [row] = await this.write(() =>
      this.db
        .update(shops)
        .set(toColumns(input))
        .where(and(eq(shops.id, id), kontorShopKept))
        .returning(),
    );
    if (!row) {
      await this.get(id); // 404 when there is no such shop
      throw new ForbiddenException(
        'Only an admin can change the shop’s Kontor shop or short name',
      );
    }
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
      if (
        pgErrorCode(error) === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'shops_key_key'
      ) {
        throw new ConflictException(
          'Another shop already uses this short name',
        );
      }
      throw error;
    }
  }
}

function listFilter(query: ShopListQueryData): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (query.q) {
    // The name or the domain, stored or as shown ("bücher-shop.ch"),
    // contains the text, ignoring case.
    const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      or(
        ilike(shops.name, pattern),
        ilike(shops.domain, pattern),
        ilike(shops.domainDisplay, pattern),
      ),
    );
  }
  if (query.type !== 'all') conditions.push(eq(shops.type, query.type));
  return and(...conditions);
}

function toColumns(input: ShopInputData) {
  return { ...input, domainDisplay: displayDomain(input.domain) };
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
    kontorShopId: row.kontorShopId,
    key: row.key,
    paymentMethods: row.paymentMethods,
    email: row.email,
    shippingFee: row.shippingFee,
    freeShippingFrom: row.freeShippingFrom,
  };
}
