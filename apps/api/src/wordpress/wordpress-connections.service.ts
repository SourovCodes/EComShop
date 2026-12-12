import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import type {
  WordPressConnection,
  WordPressConnectionInputData,
  WordPressConnectionTest,
} from '@ecomshop/shared';
import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  shops,
  shopWordPress,
  shopWordPressCategories,
  shopWordPressImages,
  shopWordPressProducts,
  type ShopWordPressRow,
} from '../db/schema.js';
import { SecretBox } from './secret-box.js';
import {
  WooCommerceClient,
  type WooCommerceSite,
} from './woocommerce.client.js';
import { wordpressWriteAccess } from './wordpress-writes.js';

/** Where each secret is stored, which its sealed value is bound to. */
const context = (shopId: string, column: 'consumer_key' | 'consumer_secret') =>
  `shop_wordpress:${shopId}:${column}`;

/** "ck_…1a2b". */
const keyHint = (key: string) => `${key.slice(0, 3)}…${key.slice(-4)}`;

/**
 * Shops' WordPress (WooCommerce) connections: the site's address and its
 * REST API key pair, kept encrypted and never answered.
 */
@Injectable()
export class WordPressConnectionsService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly secrets: SecretBox,
    private readonly woocommerce: WooCommerceClient,
    private readonly config: ConfigService,
  ) {}

  /** The shop's connection, null without one; 404 for an unknown shop. */
  async get(shopId: string): Promise<WordPressConnection | null> {
    await this.assertShop(shopId);
    const row = await this.row(shopId);
    return row ? this.toConnection(row) : null;
  }

  /**
   * Connects the shop, or changes its connection: an empty key or secret
   * keeps the saved one (a new connection needs both, 400). The keys are
   * sealed before anything is written, so a missing SECRETS_KEY (503)
   * changes nothing.
   */
  async save(
    shopId: string,
    input: WordPressConnectionInputData,
  ): Promise<WordPressConnection> {
    await this.assertShop(shopId);
    const saved = await this.row(shopId);
    const bothKeys = Boolean(input.consumerKey && input.consumerSecret);
    if (!saved && !bothKeys) {
      throw new BadRequestException(
        'Enter the consumer key and secret to connect the shop',
      );
    }
    // Saved keys only ever go to the address they were entered for: a new
    // address (a typo, another site) needs them again.
    if (saved && saved.url !== input.url && !bothKeys) {
      throw new BadRequestException(
        'The address changed: enter the consumer key and secret again',
      );
    }
    const key = input.consumerKey
      ? {
          consumerKey: this.secrets.seal(
            input.consumerKey,
            context(shopId, 'consumer_key'),
          ),
          consumerKeyHint: keyHint(input.consumerKey),
        }
      : {};
    const secret = input.consumerSecret
      ? {
          consumerSecret: this.secrets.seal(
            input.consumerSecret,
            context(shopId, 'consumer_secret'),
          ),
        }
      : {};
    const [row] = saved
      ? await this.db
          .update(shopWordPress)
          .set({ url: input.url, ...key, ...secret })
          .where(
            and(
              eq(shopWordPress.shopId, shopId),
              // Keeping a saved key: only while the address is still the
              // one checked above (not changed or removed meanwhile).
              bothKeys ? undefined : eq(shopWordPress.url, input.url),
            ),
          )
          .returning()
      : await this.db
          .insert(shopWordPress)
          .values({
            shopId,
            url: input.url,
            consumerKey: key.consumerKey!,
            consumerKeyHint: key.consumerKeyHint!,
            consumerSecret: secret.consumerSecret!,
          })
          // Connected meanwhile by another request: this one wins, as an edit.
          .onConflictDoUpdate({
            target: shopWordPress.shopId,
            set: { url: input.url, ...key, ...secret },
          })
          .returning();
    if (!row) {
      throw new BadRequestException(
        'The connection was changed or removed meanwhile: enter the consumer key and secret again',
      );
    }
    if (saved && saved.url !== input.url) {
      // Another address may be another site: links to its ids are forgotten
      // (a send finds categories again by their names, products by SKU).
      await this.forgetLinks(this.db, shopId);
    }
    return this.toConnection(row);
  }

  /** Forgets the shop's connection (its keys too); nothing to forget is fine. */
  async remove(shopId: string): Promise<void> {
    await this.assertShop(shopId);
    // Its links name another site's ids: forgotten with it.
    await this.db.transaction(async (tx) => {
      await this.forgetLinks(tx, shopId);
      await tx.delete(shopWordPress).where(eq(shopWordPress.shopId, shopId));
    });
  }

  /** The shop's category, product and picture links to its site. */
  private async forgetLinks(
    db: Pick<NodePgDatabase, 'delete'>,
    shopId: string,
  ): Promise<void> {
    await db
      .delete(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    await db
      .delete(shopWordPressProducts)
      .where(eq(shopWordPressProducts.shopId, shopId));
    await db
      .delete(shopWordPressImages)
      .where(eq(shopWordPressImages.shopId, shopId));
  }

  /** Reads the saved site with the saved keys (409 without a connection). */
  async test(shopId: string): Promise<WordPressConnectionTest> {
    return this.woocommerce.test(await this.site(shopId));
  }

  /** The saved site with its keys opened, for calling it. */
  async site(shopId: string): Promise<WooCommerceSite> {
    await this.assertShop(shopId);
    const row = await this.row(shopId);
    if (!row) {
      throw new ConflictException('This shop isn’t connected to WordPress yet');
    }
    return {
      url: row.url,
      consumerKey: this.secrets.open(
        row.consumerKey,
        context(shopId, 'consumer_key'),
      ),
      consumerSecret: this.secrets.open(
        row.consumerSecret,
        context(shopId, 'consumer_secret'),
      ),
    };
  }

  private toConnection(row: ShopWordPressRow): WordPressConnection {
    return {
      url: row.url,
      writeAccess: wordpressWriteAccess(row.url, {
        get: (name) => this.config.get<string>(name),
      }),
      consumerKeyHint: row.consumerKeyHint,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async row(shopId: string): Promise<ShopWordPressRow | undefined> {
    const [row] = await this.db
      .select()
      .from(shopWordPress)
      .where(eq(shopWordPress.shopId, shopId));
    return row;
  }

  private async assertShop(shopId: string): Promise<void> {
    const [shop] = await this.db
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
  }
}
