import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  productText,
  WORDPRESS_PRODUCT_PROBLEMS_MAX,
  type ShopType,
  type WordPressProductRun,
  type WordPressProductRunCounts,
  type WordPressProductSendKind,
} from '@ecomshop/shared';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  lt,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { pgErrorCode, UNIQUE_VIOLATION } from '../catalog/db-errors.js';
import {
  categories,
  productCategories,
  productImages,
  products,
  shops,
  shopWordPressCategories,
  shopWordPressImages,
  shopWordPressProducts,
  wordpressProductRuns,
  type WordPressProductRunRow,
} from '../db/schema.js';
import {
  WooCommerceClient,
  type WooCommerceSite,
} from './woocommerce.client.js';
import { WordPressConnectionsService } from './wordpress-connections.service.js';
import {
  planWordPressProductSend,
  type PlannedProduct,
  type SendProduct,
  taxSettingMismatch,
} from './wordpress-product-send-plan.js';
import { isLocalAddress, wordpressWriteAccess } from './wordpress-writes.js';

type Db = NodePgDatabase;

/** Products a batch call takes. */
const BATCH = 50;
/** …of which with pictures to fetch, which WordPress does during the call. */
const BATCH_WITH_PICTURES = 10;

/** Batches of products, fewer in one when pictures are to be fetched. */
function batches(items: PlannedProduct[]): PlannedProduct[][] {
  const result: PlannedProduct[][] = [];
  let chunk: PlannedProduct[] = [];
  let pictured = 0;
  for (const item of items) {
    const fetches = item.write.images?.some((image) => 'src' in image) ?? false;
    if (
      chunk.length === BATCH ||
      (fetches && pictured === BATCH_WITH_PICTURES)
    ) {
      result.push(chunk);
      chunk = [];
      pictured = 0;
    }
    chunk.push(item);
    if (fetches) pictured++;
  }
  if (chunk.length) result.push(chunk);
  return result;
}
/** A batch with pictures to fetch can take WordPress a while. */
const BATCH_TIMEOUT_MS = 120_000;
/** Reading every WooCommerce product, in the background (no one waits). */
const READ_DEADLINE_MS = 15 * 60_000;
const HEARTBEAT_MS = 20_000;
/** A running run not stamped for this long was left by a stopped API. */
const ABANDONED_AFTER_MS = 90_000;
const CHECK_MS = 60_000;
const PROGRESS_EVERY_MS = 1000;
const RUNS_LISTED = 10;

/** Thrown inside a run when Stop was pressed. */
class Stopped extends Error {}

/**
 * Thrown inside a run whose row is no longer running (another process
 * found it unstamped and closed it): it stops without writing.
 */
class Lost extends Error {}

type Running = {
  runId: string;
  stop: boolean;
  /** Its row was closed meanwhile (see Lost). */
  lost: boolean;
  /** Reading WooCommerce, which Stop cuts short. */
  reading: boolean;
  /** Cuts requests short: reading on Stop, anything on shutdown. */
  abort: AbortController;
  promise: Promise<void>;
};

/** How long shutting down waits for runs to stop. */
const SHUTDOWN_WAIT_MS = 5000;

type Progress = {
  id: string;
  phase: WordPressProductRun['phase'];
  done: number;
  total: number;
  counts: Partial<WordPressProductRunCounts> & { problems?: number };
  problems: string[];
  writtenAt: number;
};

/**
 * Sends a shop's products to its WordPress site in the background, one run
 * per shop at a time (the database allows one running row each): reads
 * WooCommerce's products (the trashed ones too), plans each of ours
 * (`planWordPressProductSend`), then sends them in batches, keeping which
 * WooCommerce product and media each became. What's done stays when a run
 * stops or fails; the next run goes on from there (a product sent without
 * its link saved is found again by its SKU).
 */
@Injectable()
export class WordPressProductSendService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(WordPressProductSendService.name);
  /** This process's runs, by shop. */
  private readonly running = new Map<string, Running>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly connections: WordPressConnectionsService,
    private readonly woocommerce: WooCommerceClient,
    private readonly config: ConfigService,
    private readonly disk: StorageDisk,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.closeAbandoned();
    this.timer = setInterval(() => void this.closeAbandoned(), CHECK_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    const runs = [...this.running.values()];
    for (const run of runs) {
      run.stop = true;
      run.abort.abort(new Stopped());
    }
    // A run closes its row once its request is cut; one that doesn't in
    // time is marked interrupted by the next process.
    await Promise.race([
      Promise.all(runs.map((run) => run.promise)),
      new Promise((resolve) => setTimeout(resolve, SHUTDOWN_WAIT_MS).unref()),
    ]);
  }

  /** Marks interrupted the runs whose process stopped stamping them. */
  async closeAbandoned(): Promise<void> {
    const mine = [...this.running.values()].map((run) => run.runId);
    try {
      await this.db
        .update(wordpressProductRuns)
        .set({
          status: 'interrupted',
          finishedAt: wordpressProductRuns.heartbeatAt,
        })
        .where(
          and(
            eq(wordpressProductRuns.status, 'running'),
            lt(
              wordpressProductRuns.heartbeatAt,
              new Date(Date.now() - ABANDONED_AFTER_MS),
            ),
            mine.length ? notInArray(wordpressProductRuns.id, mine) : undefined,
          ),
        );
    } catch (error) {
      this.logger.error(
        `Could not close interrupted product sends: ${message(error)}`,
      );
    }
  }

  /** Starts sending in the background; 409 while one runs for the shop. */
  async start(
    shopId: string,
    kind: WordPressProductSendKind,
  ): Promise<WordPressProductRun> {
    if (this.running.has(shopId)) throw alreadyRunning();
    const site = await this.connections.site(shopId);
    const access = wordpressWriteAccess(site.url, {
      get: (name) => this.config.get<string>(name),
    });
    if (access === 'off') {
      throw new ForbiddenException(
        'Writing to WordPress is turned off here: only the live API (WORDPRESS_WRITES=on) or a .local test site may',
      );
    }
    await this.requireCategoriesSent(shopId, site);
    await this.closeAbandoned();
    let row: WordPressProductRunRow;
    try {
      [row] = await this.db
        .insert(wordpressProductRuns)
        .values({ shopId, siteUrl: site.url, kind })
        .returning();
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw alreadyRunning();
      throw error;
    }
    const run: Running = {
      runId: row.id,
      stop: false,
      lost: false,
      reading: false,
      abort: new AbortController(),
      promise: Promise.resolve(),
    };
    const heartbeat = setInterval(() => {
      this.db
        .update(wordpressProductRuns)
        .set({ heartbeatAt: new Date() })
        .where(
          and(
            eq(wordpressProductRuns.id, row.id),
            eq(wordpressProductRuns.status, 'running'),
          ),
        )
        .returning({ id: wordpressProductRuns.id })
        .then((rows) => {
          if (rows.length === 0) run.lost = true;
        })
        .catch((error: unknown) =>
          this.logger.warn(`Product send heartbeat failed: ${message(error)}`),
        );
    }, HEARTBEAT_MS);
    heartbeat.unref();
    this.running.set(shopId, run);
    run.promise = this.execute(row, site, run).finally(() => {
      clearInterval(heartbeat);
      this.running.delete(shopId);
    });
    return toRun(row);
  }

  /** Asks the shop's run to stop (between batches). */
  async stop(shopId: string): Promise<WordPressProductRun | null> {
    const run = this.running.get(shopId);
    if (run) {
      run.stop = true;
      // Reading is cut at once; a batch being sent is let finish.
      if (run.reading) run.abort.abort(new Stopped());
    }
    return this.current(shopId);
  }

  async current(shopId: string): Promise<WordPressProductRun | null> {
    const [row] = await this.db
      .select()
      .from(wordpressProductRuns)
      .where(
        and(
          eq(wordpressProductRuns.shopId, shopId),
          eq(wordpressProductRuns.status, 'running'),
        ),
      );
    return row ? toRun(row) : null;
  }

  /** The shop's latest runs, newest first. */
  async runs(shopId: string): Promise<WordPressProductRun[]> {
    const rows = await this.db
      .select()
      .from(wordpressProductRuns)
      .where(eq(wordpressProductRuns.shopId, shopId))
      .orderBy(desc(wordpressProductRuns.startedAt))
      .limit(RUNS_LISTED);
    return rows.map(toRun);
  }

  /** Waits for the shop's run to end (for tests). */
  async idle(shopId: string): Promise<void> {
    await this.running.get(shopId)?.promise;
  }

  /**
   * Products would lose their categories in WooCommerce if the shop's
   * categories were never sent: 409 then.
   */
  private async requireCategoriesSent(shopId: string, site: WooCommerceSite) {
    const [{ active, sent }] = (
      await this.db.execute<{ active: number; sent: number }>(sql`
        select
          (select count(*)::int from ${categories}
            where shop_id = ${shopId} and active) as active,
          (select count(*)::int from ${shopWordPressCategories}
            where shop_id = ${shopId} and site_url = ${site.url}
              and category_id is not null) as sent`)
    ).rows;
    if (active > 0 && sent === 0) {
      throw new ConflictException(
        'Send this shop’s categories first: products are put in them',
      );
    }
  }

  private async execute(
    row: WordPressProductRunRow,
    site: WooCommerceSite,
    run: Running,
  ): Promise<void> {
    const progress: Progress = {
      id: row.id,
      phase: 'reading',
      done: 0,
      total: 0,
      counts: {},
      problems: [],
      writtenAt: 0,
    };
    try {
      run.reading = true;
      const reading = {
        deadlineMs: READ_DEADLINE_MS,
        signal: run.abort.signal,
      };
      const [woo, trashed, includesTax] = await Promise.all([
        this.woocommerce.products(site, reading),
        this.woocommerce.products(site, { ...reading, trashed: true }),
        this.woocommerce.pricesIncludeTax(site),
      ]).finally(() => (run.reading = false));
      this.check(run);
      const shopType = await this.shopType(row.shopId);
      const mismatch = taxSettingMismatch(shopType, includesTax);
      if (mismatch) problem(progress, mismatch);
      await this.forgetOtherSites(row.shopId, site);
      const ours = await this.read(row.shopId, site, shopType);
      if (ours.picturesLeftOut) {
        problem(
          progress,
          `Pictures aren’t sent: they’re served from ${ours.picturesLeftOut}, a local address WordPress refuses to fetch from. Products keep WooCommerce’s pictures.`,
        );
      }
      const plan = planWordPressProductSend({
        kind: row.kind as WordPressProductSendKind,
        wooProducts: woo.items,
        trashed: trashed.items,
        ...ours,
      });
      if (plan.staleLinks.length) {
        await this.db
          .delete(shopWordPressProducts)
          .where(
            and(
              eq(shopWordPressProducts.shopId, row.shopId),
              eq(shopWordPressProducts.siteUrl, site.url),
              inArray(shopWordPressProducts.wooId, plan.staleLinks),
            ),
          );
      }
      for (const text of plan.problems) {
        problem(progress, text);
        count(progress, 'failed');
      }
      count(progress, 'unchanged', plan.unchanged);

      progress.phase = 'products';
      progress.total = plan.items.length;
      await this.save(progress, true);
      const productOf = new Map(ours.products.map((p) => [p.id, p]));
      const retry: PlannedProduct[] = [];
      for (const chunk of batches(plan.items)) {
        this.check(run);
        await this.send(row.shopId, site, chunk, progress, run, (item) => {
          // Media deleted in WordPress: send its pictures again by address.
          const product = productOf.get(item.productId);
          if (!product) return false;
          retry.push({
            ...item,
            write: {
              ...item.write,
              images: product.images.map((image) => ({
                src: image.url,
                alt: image.alt,
              })),
            },
          });
          return true;
        });
        await this.save(progress);
      }
      for (const chunk of batches(retry)) {
        this.check(run);
        await this.send(row.shopId, site, chunk, progress, run, () => false);
        await this.save(progress);
      }
      await this.finish(progress, 'done');
    } catch (error) {
      if (error instanceof Lost) {
        this.logger.warn(
          `A product send to ${site.url} was closed by another process: stopped`,
        );
        return;
      }
      if (error instanceof Stopped || run.stop) {
        await this.finish(progress, 'stopped');
        return;
      }
      if (!(error instanceof HttpException)) {
        this.logger.error(`Product send failed: ${message(error)}`);
      }
      await this.finish(progress, 'failed', message(error));
    }
  }

  private check(run: Running) {
    if (run.lost) throw new Lost();
    if (run.stop) throw new Stopped();
  }

  /**
   * One batch call; each product's answer saves its link and its pictures'
   * media ids, or counts as failed with WooCommerce's reason. `retry` takes
   * a product refused for a picture named by media id, to send once more.
   */
  private async send(
    shopId: string,
    site: WooCommerceSite,
    chunk: PlannedProduct[],
    progress: Progress,
    run: Running,
    retry: (item: PlannedProduct) => boolean,
  ) {
    const creates = chunk.filter((item) => item.action === 'create');
    const updates = chunk.filter((item) => item.action !== 'create');
    let answer: Awaited<ReturnType<WooCommerceClient['batchProducts']>>;
    try {
      answer = await this.woocommerce.batchProducts(
        site,
        {
          create: creates.map((item) => item.write),
          update: updates.map((item) => ({
            ...item.write,
            id: item.wooId as number,
          })),
        },
        { timeoutMs: BATCH_TIMEOUT_MS, signal: run.abort.signal },
      );
    } catch (error) {
      // No answer (a timeout, say): WordPress may have made some anyway.
      if (!(error instanceof Stopped))
        await this.recover(shopId, site, creates);
      throw error;
    }
    const outcomes = [
      ...creates.map((item, n) => ({ item, result: answer.create[n] })),
      ...updates.map((item, n) => ({ item, result: answer.update[n] })),
    ];
    const linked: Array<typeof shopWordPressProducts.$inferInsert> = [];
    const media: Array<typeof shopWordPressImages.$inferInsert> = [];
    for (const { item, result } of outcomes) {
      if ('error' in result) {
        // Only a media id WordPress no longer has (deleted there): a
        // picture that couldn't be fetched says so in other words.
        const byMediaId = item.write.images?.some((image) => 'id' in image);
        if (byMediaId && /invalid image id/i.test(result.error)) {
          await this.forgetImages(shopId, site, item.imageIds);
          if (retry(item)) continue;
        }
        problem(progress, `${item.sku}: ${result.error}`);
        count(progress, 'failed');
        progress.done++;
        continue;
      }
      linked.push({
        shopId,
        siteUrl: site.url,
        wooId: result.id,
        productId: item.productId,
        sentHash: item.hash,
      });
      if (
        item.imageIds.length &&
        result.images.length === item.imageIds.length &&
        result.images.every((id) => id > 0)
      ) {
        item.imageIds.forEach((imageId, n) =>
          media.push({
            shopId,
            siteUrl: site.url,
            imageId,
            wooMediaId: result.images[n],
          }),
        );
      }
      count(
        progress,
        item.action === 'create'
          ? 'created'
          : item.action === 'restore'
            ? 'restored'
            : 'updated',
      );
      progress.done++;
    }
    await this.saveLinks(linked, media);
  }

  /** Saves products' links and their pictures' media ids, one statement each. */
  private async saveLinks(
    linked: Array<typeof shopWordPressProducts.$inferInsert>,
    media: Array<typeof shopWordPressImages.$inferInsert>,
  ) {
    if (linked.length) {
      await this.db
        .insert(shopWordPressProducts)
        .values(linked)
        .onConflictDoUpdate({
          target: [
            shopWordPressProducts.shopId,
            shopWordPressProducts.siteUrl,
            shopWordPressProducts.productId,
          ],
          set: {
            wooId: sql`excluded.woo_id`,
            sentHash: sql`excluded.sent_hash`,
            sentAt: new Date(),
          },
        });
    }
    if (media.length) {
      await this.db
        .insert(shopWordPressImages)
        .values(media)
        .onConflictDoUpdate({
          target: [
            shopWordPressImages.shopId,
            shopWordPressImages.siteUrl,
            shopWordPressImages.imageId,
          ],
          set: { wooMediaId: sql`excluded.woo_media_id` },
        });
    }
  }

  /**
   * After a batch got no answer: links the products it was creating that
   * WooCommerce has now (found by SKU), with their pictures' media ids, so
   * the next send doesn't upload those pictures again. Changed ones can't
   * be told apart from before, so they're sent again then.
   */
  private async recover(
    shopId: string,
    site: WooCommerceSite,
    creates: PlannedProduct[],
  ) {
    try {
      const found = await this.woocommerce.productsBySku(
        site,
        creates.map((item) => item.sku),
      );
      const bySku = new Map(found.map((p) => [p.sku.toLowerCase(), p]));
      const linked: Array<typeof shopWordPressProducts.$inferInsert> = [];
      const media: Array<typeof shopWordPressImages.$inferInsert> = [];
      for (const item of creates) {
        const made = bySku.get(item.sku.toLowerCase());
        if (!made || made.id <= 0) continue;
        linked.push({
          shopId,
          siteUrl: site.url,
          wooId: made.id,
          productId: item.productId,
          sentHash: item.hash,
        });
        if (
          item.imageIds.length &&
          made.images.length === item.imageIds.length &&
          made.images.every((id) => id > 0)
        ) {
          item.imageIds.forEach((imageId, n) =>
            media.push({
              shopId,
              siteUrl: site.url,
              imageId,
              wooMediaId: made.images[n],
            }),
          );
        }
      }
      await this.saveLinks(linked, media);
    } catch (error) {
      this.logger.warn(
        `Couldn’t read back a product batch that got no answer: ${message(error)}`,
      );
    }
  }

  private async forgetImages(
    shopId: string,
    site: WooCommerceSite,
    imageIds: string[],
  ) {
    if (!imageIds.length) return;
    await this.db
      .delete(shopWordPressImages)
      .where(
        and(
          eq(shopWordPressImages.shopId, shopId),
          eq(shopWordPressImages.siteUrl, site.url),
          inArray(shopWordPressImages.imageId, imageIds),
        ),
      );
  }

  /** Links made for another address name another site's ids: forgotten. */
  private async forgetOtherSites(shopId: string, site: WooCommerceSite) {
    await this.db
      .delete(shopWordPressProducts)
      .where(
        and(
          eq(shopWordPressProducts.shopId, shopId),
          ne(shopWordPressProducts.siteUrl, site.url),
        ),
      );
    await this.db
      .delete(shopWordPressImages)
      .where(
        and(
          eq(shopWordPressImages.shopId, shopId),
          ne(shopWordPressImages.siteUrl, site.url),
        ),
      );
  }

  private async shopType(shopId: string): Promise<ShopType> {
    const [shop] = await this.db
      .select({ type: shops.type })
      .from(shops)
      .where(eq(shops.id, shopId));
    return shop.type;
  }

  /** Our products as the shop gets them, and what was sent before. */
  private async read(shopId: string, site: WooCommerceSite, type: ShopType) {
    const [
      rows,
      images,
      shopCategories,
      inCategories,
      categoryLinks,
      links,
      media,
    ] = await Promise.all([
      this.db.select().from(products).orderBy(asc(products.sku)),
      this.db
        .select({
          id: productImages.id,
          productId: productImages.productId,
          key: productImages.key,
          alt: productImages.alt,
        })
        .from(productImages)
        .orderBy(asc(productImages.productId), asc(productImages.position)),
      this.db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          active: categories.active,
        })
        .from(categories)
        .where(eq(categories.shopId, shopId)),
      this.db
        .select({
          productId: productCategories.productId,
          categoryId: productCategories.categoryId,
        })
        .from(productCategories)
        .innerJoin(categories, eq(categories.id, productCategories.categoryId))
        .where(eq(categories.shopId, shopId)),
      this.db
        .select({
          categoryId: shopWordPressCategories.categoryId,
          wooId: shopWordPressCategories.wooId,
        })
        .from(shopWordPressCategories)
        .where(
          and(
            eq(shopWordPressCategories.shopId, shopId),
            eq(shopWordPressCategories.siteUrl, site.url),
          ),
        ),
      this.db
        .select({
          productId: shopWordPressProducts.productId,
          wooId: shopWordPressProducts.wooId,
          sentHash: shopWordPressProducts.sentHash,
        })
        .from(shopWordPressProducts)
        .where(
          and(
            eq(shopWordPressProducts.shopId, shopId),
            eq(shopWordPressProducts.siteUrl, site.url),
          ),
        ),
      this.db
        .select({
          imageId: shopWordPressImages.imageId,
          wooMediaId: shopWordPressImages.wooMediaId,
        })
        .from(shopWordPressImages)
        .where(
          and(
            eq(shopWordPressImages.shopId, shopId),
            eq(shopWordPressImages.siteUrl, site.url),
          ),
        ),
    ]);

    // Only categories shown (active, and every one above too) and sent.
    const byId = new Map(shopCategories.map((c) => [c.id, c]));
    const shown = (id: string): boolean => {
      const seen = new Set<string>();
      for (
        let c = byId.get(id);
        c;
        c = c.parentId ? byId.get(c.parentId) : undefined
      ) {
        if (!c.active || seen.has(c.id)) return false;
        seen.add(c.id);
      }
      return byId.has(id);
    };
    const categoryWoo = new Map<string, number>();
    for (const link of categoryLinks) {
      if (link.categoryId && shown(link.categoryId)) {
        categoryWoo.set(link.categoryId, link.wooId);
      }
    }
    const categoriesOf = new Map<string, string[]>();
    for (const { productId, categoryId } of inCategories) {
      categoriesOf.set(productId, [
        ...(categoriesOf.get(productId) ?? []),
        categoryId,
      ]);
    }
    // WordPress fetches each picture from its address: one it would refuse
    // (development's localhost) leaves pictures out, rather than failing
    // every product that has one.
    const mediaOrigin = new URL(this.disk.url('x'), 'http://localhost').origin;
    const picturesLeftOut =
      images.length > 0 && isLocalAddress(this.disk.url(images[0].key))
        ? mediaOrigin
        : null;
    const imagesOf = new Map<string, SendProduct['images']>();
    for (const image of picturesLeftOut ? [] : images) {
      imagesOf.set(image.productId, [
        ...(imagesOf.get(image.productId) ?? []),
        { id: image.id, url: this.disk.url(image.key), alt: image.alt },
      ]);
    }
    const price = {
      b2c: 'priceB2c',
      b2b: 'priceB2b',
      edu: 'priceEdu',
    } as const;
    const sendProducts: SendProduct[] = rows.map((p) => {
      const text = productText(
        {
          name: { b2c: p.nameB2c, b2b: p.nameB2b, edu: p.nameEdu },
          shortDescription: {
            b2c: p.shortDescriptionB2c,
            b2b: p.shortDescriptionB2b,
            edu: p.shortDescriptionEdu,
          },
          longDescription: {
            b2c: p.longDescriptionB2c,
            b2b: p.longDescriptionB2b,
            edu: p.longDescriptionEdu,
          },
        },
        type,
      );
      return {
        id: p.id,
        sku: p.sku,
        ...text,
        price: p[price[type]],
        stock: p.stock,
        active: p.active && p.inKontor !== false,
        categoryIds: categoriesOf.get(p.id) ?? [],
        images: imagesOf.get(p.id) ?? [],
      };
    });
    return {
      products: sendProducts,
      links,
      categoryWoo,
      imageMedia: new Map(media.map((m) => [m.imageId, m.wooMediaId])),
      picturesLeftOut,
    };
  }

  /** Writes progress, at most once a second unless `now`. */
  private async save(progress: Progress, now = false) {
    if (!now && Date.now() - progress.writtenAt < PROGRESS_EVERY_MS) return;
    progress.writtenAt = Date.now();
    await this.db
      .update(wordpressProductRuns)
      .set(state(progress))
      .where(
        and(
          eq(wordpressProductRuns.id, progress.id),
          eq(wordpressProductRuns.status, 'running'),
        ),
      );
  }

  private async finish(
    progress: Progress,
    status: 'done' | 'stopped' | 'failed',
    error?: string,
  ) {
    try {
      await this.db
        .update(wordpressProductRuns)
        .set({
          ...state(progress),
          status,
          error: error ?? null,
          finishedAt: new Date(),
        })
        .where(
          and(
            eq(wordpressProductRuns.id, progress.id),
            eq(wordpressProductRuns.status, 'running'),
          ),
        );
    } catch (failure) {
      this.logger.error(`Could not close a product send: ${message(failure)}`);
    }
  }
}

function state(progress: Progress) {
  return {
    phase: progress.phase,
    done: progress.done,
    total: progress.total,
    counts: progress.counts as Record<string, number>,
    problems: progress.problems,
  };
}

function count(
  progress: Progress,
  key: keyof WordPressProductRunCounts,
  by = 1,
) {
  progress.counts[key] = (progress.counts[key] ?? 0) + by;
}

/** Keeps the first problems; counts them all. */
function problem(progress: Progress, text: string) {
  progress.counts.problems = (progress.counts.problems ?? 0) + 1;
  if (progress.problems.length < WORDPRESS_PRODUCT_PROBLEMS_MAX) {
    progress.problems.push(text);
  }
}

function alreadyRunning() {
  return new ConflictException(
    'Products are already being sent to this shop’s WordPress site',
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toRun(row: WordPressProductRunRow): WordPressProductRun {
  const { problems, ...counts } = row.counts;
  return {
    id: row.id,
    kind: row.kind as WordPressProductRun['kind'],
    status: row.status as WordPressProductRun['status'],
    phase: row.phase as WordPressProductRun['phase'],
    done: row.done,
    total: row.total,
    counts,
    problems: row.problems,
    problemCount: problems ?? row.problems.length,
    error: row.error,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
