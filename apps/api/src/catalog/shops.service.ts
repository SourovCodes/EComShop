import {
  BadRequestException,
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
  isShopKey,
  SHOP_KEYS,
  SHOPS,
  shopSettingsSchema,
  type Shop,
  type ShopInputData,
  type ShopListQueryData,
  type ShopPage,
  type ShopType,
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

/** A shop's row when it is first made. */
export type NewShop = Omit<ShopInputData, 'settings'> & {
  key: string;
  name: string;
  type: ShopType;
  settings?: Record<string, unknown>;
};

@Injectable()
export class ShopsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ShopsService.name);

  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.ensureCodedShops();
      await this.fillDomainDisplay();
    } catch (error) {
      // The API still serves health checks; the shops wait for the database.
      this.logger.error(
        `Could not prepare the shops: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Every shop written in code (SHOPS) gets its row: a new one with its
   * default settings, one already there with its name and type as the
   * code has them now. What was edited in the admin stays.
   */
  async ensureCodedShops(): Promise<void> {
    for (const key of SHOP_KEYS) {
      const { name, type, defaults } = SHOPS[key];
      await this.db
        .insert(shops)
        .values({
          key,
          name,
          type,
          paymentMethods: ['invoice'],
          settings: defaults,
        })
        .onConflictDoUpdate({ target: shops.key, set: { name, type } });
    }
  }

  /**
   * The settings a save leaves the shop with: the stored ones when the
   * input leaves them out, or when the shop is no longer in code (nothing
   * of its own to edit, so a stale value never blocks saving its domain);
   * otherwise the input, as the shop's schema allows (400 if not).
   */
  private nextSettings(
    current: Shop,
    input: Record<string, unknown> | undefined,
  ): Record<string, unknown> {
    if (input === undefined || !isShopKey(current.key)) return current.settings;
    const parsed = shopSettingsSchema(current.key).safeParse(input);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      throw new BadRequestException(
        `Settings: ${[...issue.path, issue.message].join(': ')}`,
      );
    }
    return parsed.data;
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

  /**
   * Adds a shop's row. Not an endpoint: shops are written in code, and
   * only the tests make others.
   */
  async create(shop: NewShop): Promise<Shop> {
    const [row] = await this.write(() =>
      this.db
        .insert(shops)
        .values({
          ...shop,
          settings: shop.settings ?? {},
          domainDisplay: displayDomain(shop.domain),
        })
        .returning(),
    );
    return toShop(row);
  }

  /**
   * Replaces everything edited in the admin; the shop's own settings, when
   * sent, must be what its schema in SHOPS allows (400 otherwise). With `kontorShopLocked` (a shop manager), the
   * Kontor shop must stay as it is (403 otherwise).
   */
  async update(
    id: string,
    input: ShopInputData,
    { kontorShopLocked = false }: { kontorShopLocked?: boolean } = {},
  ): Promise<Shop> {
    // Checked in the update itself, so an admin's change made meanwhile
    // can't be written over with the old Kontor shop.
    const kontorShopKept = kontorShopLocked
      ? sql`lower(coalesce(${shops.kontorShopId}, '')) = lower(${input.kontorShopId ?? ''})`
      : undefined;
    const current = await this.get(id);
    const settings = this.nextSettings(current, input.settings);
    const [row] = await this.write(() =>
      this.db
        .update(shops)
        .set({
          domain: input.domain,
          domainDisplay: displayDomain(input.domain),
          kontorShopId: input.kontorShopId,
          paymentMethods: input.paymentMethods,
          settings,
        })
        .where(and(eq(shops.id, id), kontorShopKept))
        .returning(),
    );
    if (!row) {
      throw new ForbiddenException(
        'Only an admin can change the shop’s Kontor shop',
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

function notFound() {
  return new NotFoundException('Shop not found');
}

function toShop(row: ShopRow): Shop {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    type: row.type,
    domain: row.domain,
    kontorShopId: row.kontorShopId,
    paymentMethods: row.paymentMethods,
    settings: row.settings,
  };
}
