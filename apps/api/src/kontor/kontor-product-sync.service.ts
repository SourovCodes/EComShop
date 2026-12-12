import {
  ConflictException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  KONTOR_SYNC_PROBLEMS_MAX,
  PRODUCT_IMAGE_MAX_BYTES,
  type KontorImageLeftOut,
  type KontorImageSkip,
  type KontorSettings,
  type KontorSettingsAnswer,
  type KontorSyncCounts,
  type KontorSyncKind,
  type KontorSyncRun,
} from '@ecomshop/shared';
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  lt,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { pgErrorCode, UNIQUE_VIOLATION } from '../catalog/db-errors.js';
import { ProductImagesService } from '../catalog/product-images.service.js';
import {
  categories,
  kontorSettings,
  kontorSyncRuns,
  manufacturers,
  productCategories,
  productImages,
  products,
  type KontorSyncRunRow,
} from '../db/schema.js';
import { KontorManufacturersService } from './kontor-manufacturers.service.js';
import {
  hasColumns,
  planKontorProduct,
  type KontorArticle,
} from './kontor-product-plan.js';
import { KontorClient, type KontorShopType } from './kontor.client.js';
import { budget, limiter } from '../catalog/limiter.js';

type Db = NodePgDatabase;

/** Articles per page from Kontor (its most is 2000). */
const PAGE_SIZE = 2000;
/** Products written per transaction. */
const BATCH = 200;
/**
 * Products whose images are synced at once. Each one's database work takes
 * a connection from the pool (20, `connectionConfig`), so this leaves room
 * for the run's progress, its heartbeat and admin requests.
 */
const IMAGE_PRODUCTS_AT_ONCE = 12;
/**
 * Limits for the image step, over all products. Measured from the server:
 * a download takes about 30 ms (8 at once serve over 200 files a second),
 * processing about 44 ms of CPU (its own limit, `PROCESSING`), and the
 * two uploads to storage most of the rest, so uploads get the most places.
 * Each step frees its place when done, so a slow upload doesn't hold up
 * downloads. `IMAGES_IN_FLIGHT` bounds how many are under way, and so in
 * memory, at once.
 */
export const DOWNLOADS_AT_ONCE = 8;
const UPLOADS_AT_ONCE = 16;
// At least the steps' places added up (8 + 3 + 16), so each can fill.
const IMAGES_IN_FLIGHT = 28;
/**
 * Bytes the image step may hold at once (each file twice: its download and
 * the stripped copy). Files average about 400 KB, so this only bites when
 * many large ones come together; with 8 downloaded files waiting for room
 * (20 MB each at most) the worst is about 400 MB, well inside the API's 1 GB.
 */
const IMAGE_BYTES_AT_ONCE = 256 * 1024 * 1024;
// Kontor's image server can take half a minute for one file.
const IMAGE_TIMEOUT_MS = 60_000;
const DEFAULT_IMAGES_URL = 'https://daten.3ag.ch/images/';
/** Downloads in a row that get no answer before the image step gives up. */
export const SERVER_DOWN_AFTER = 20;
/** How often automatic syncs are checked for. */
const AUTO_CHECK_MS = 60_000;
/** How often the process doing a run stamps its row. */
const HEARTBEAT_MS = 20_000;
/**
 * A running run whose stamp is older than this was left by an API process
 * that stopped. (Another process starting meanwhile, like a deploy's new
 * container or a dev server restarting, leaves a live one alone.)
 */
const ABANDONED_AFTER_MS = 90_000;
/** Progress is written at most this often. */
const PROGRESS_EVERY_MS = 1000;
const SHOP_TYPES: KontorShopType[] = ['B2C', 'B2B', 'EDU'];

/** Thrown inside a run when the admin pressed Stop. */
class Stopped extends Error {}
/**
 * Thrown inside a run whose row is no longer running (another process
 * found it unstamped and closed it): it stops without writing.
 */
class Lost extends Error {}
/**
 * An image download the server didn't serve: no answer, or a refusal that
 * isn't about the file (e.g. 415, 429 or 5xx from a server that's
 * overloaded or blocking us). Enough in a row stop the image step.
 */
class Unreachable extends Error {}
/** A Kontor image file that can never be taken as it is. */
class Unusable extends Error {}

/**
 * Whether a file failed for good: one we refuse, or one that isn't a
 * picture we take (image processing answers 413 or 415). Anything else
 * (no answer, a server error, storage failing) is tried again next sync.
 */
function isUnusable(error: unknown): boolean {
  return (
    error instanceof Unusable ||
    error instanceof UnsupportedMediaTypeException ||
    error instanceof PayloadTooLargeException
  );
}

/** A running sync's state, kept in memory and written to its row. */
type Progress = {
  id: string;
  phase: KontorSyncRun['phase'];
  done: number;
  total: number;
  detail: string | null;
  phaseStartedAt: Date;
  stepStartedAt: Date | null;
  counts: KontorSyncCounts;
  problems: string[];
  writtenAt: number;
};

/**
 * Syncs products from Kontor in the background, one run at a time (the
 * database allows one running row): manufacturers first, then every
 * article's details for the three shop types, then their images. A
 * "changes" run asks Kontor only for articles changed since the last good
 * run (`updatefrom`); a "full" one reads every article and makes the
 * products Kontor no longer has inactive. Progress, counts and problems
 * are kept in the run's row, which the admin polls.
 */
@Injectable()
export class KontorProductSyncService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(KontorProductSyncService.name);
  private stopRequested = false;
  private running: Promise<void> | null = null;
  /** The run this process is doing; never closed as abandoned here. */
  private runId: string | null = null;
  /** Its row was closed meanwhile (see Lost). */
  private lost = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly kontor: KontorClient,
    private readonly manufacturerSync: KontorManufacturersService,
    private readonly images: ProductImagesService,
    private readonly config: ConfigService,
  ) {}

  /** Closes runs left by a stopped API; automatic syncs start. */
  async onApplicationBootstrap(): Promise<void> {
    await this.closeAbandoned();
    this.timer = setInterval(() => void this.tick(), AUTO_CHECK_MS);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    await this.closeAbandoned();
    await this.autoSync();
  }

  /**
   * Marks interrupted the running run whose process stopped stamping it
   * (the API stopped while it ran), so another can start.
   */
  async closeAbandoned(): Promise<void> {
    try {
      await this.db
        .update(kontorSyncRuns)
        .set({ status: 'interrupted', finishedAt: kontorSyncRuns.heartbeatAt })
        .where(
          and(
            eq(kontorSyncRuns.status, 'running'),
            lt(
              kontorSyncRuns.heartbeatAt,
              new Date(Date.now() - ABANDONED_AFTER_MS),
            ),
            // After a pause (a laptop asleep) this process's own run looks
            // unstamped too, but it is still going.
            this.runId ? ne(kontorSyncRuns.id, this.runId) : undefined,
          ),
        );
    } catch (error) {
      this.logger.error(`Could not close interrupted syncs: ${message(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    this.stopRequested = true;
    await this.running;
  }

  /** Starts a run in the background; 409 while one is running. */
  async start(
    kind: KontorSyncKind,
    trigger: 'manual' | 'auto',
  ): Promise<KontorSyncRun> {
    // This process's own run, even if its row was closed meanwhile.
    if (this.running) throw alreadyRunning(false);
    await this.closeAbandoned();
    let row: KontorSyncRunRow;
    try {
      [row] = await this.db
        .insert(kontorSyncRuns)
        .values({ kind, trigger })
        .returning();
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        throw alreadyRunning(await this.runningLooksCutOff());
      }
      throw error;
    }
    this.stopRequested = false;
    this.lost = false;
    this.runId = row.id;
    const id = row.id;
    const heartbeat = setInterval(() => {
      this.db
        .update(kontorSyncRuns)
        .set({ heartbeatAt: new Date() })
        .where(
          and(eq(kontorSyncRuns.id, id), eq(kontorSyncRuns.status, 'running')),
        )
        .returning({ id: kontorSyncRuns.id })
        .then((rows) => {
          if (rows.length === 0) this.lost = true;
        })
        .catch((error: unknown) =>
          this.logger.warn(`Kontor sync heartbeat failed: ${message(error)}`),
        );
    }, HEARTBEAT_MS);
    heartbeat.unref();
    this.running = this.execute(row).finally(() => {
      clearInterval(heartbeat);
      this.running = null;
      this.runId = null;
    });
    return toRun(row);
  }

  /** Whether the running run hasn't been stamped lately (an API restart). */
  private async runningLooksCutOff(): Promise<boolean> {
    const [row] = await this.db
      .select({ heartbeatAt: kontorSyncRuns.heartbeatAt })
      .from(kontorSyncRuns)
      .where(eq(kontorSyncRuns.status, 'running'));
    return !!row && Date.now() - row.heartbeatAt.getTime() > 2 * HEARTBEAT_MS;
  }

  /** Asks the running sync to stop (it does between steps). */
  async stop(): Promise<KontorSyncRun | null> {
    if (this.running) this.stopRequested = true;
    return this.current();
  }

  async current(): Promise<KontorSyncRun | null> {
    const [row] = await this.db
      .select()
      .from(kontorSyncRuns)
      .where(eq(kontorSyncRuns.status, 'running'));
    return row ? toRun(row) : null;
  }

  /**
   * Kontor images left out until they're fixed in Kontor (each product's
   * `kontor_image_skips`), by SKU, then in the order they were found.
   * Only products Kontor still has: a removed one's files can't be fixed
   * there, and its skips are cleared if it comes back with other files.
   */
  async imagesLeftOut(): Promise<KontorImageLeftOut[]> {
    const result = await this.db.execute<KontorImageLeftOut>(sql`
      select p.id as "productId", p.sku,
        coalesce(nullif(p.name_b2c, ''), nullif(p.name_b2b, ''), p.name_edu) as name,
        s->>'file' as file, s->>'reason' as reason
      from ${products} p,
        jsonb_array_elements(p.kontor_image_skips) with ordinality as x(s, n)
      where p.kontor_image_skips is not null and p.in_kontor
      order by p.sku collate "natural_de", p.id, x.n`);
    return result.rows;
  }

  /** The latest runs, newest first. */
  async runs(limit = 20): Promise<KontorSyncRun[]> {
    const rows = await this.db
      .select()
      .from(kontorSyncRuns)
      .orderBy(desc(kontorSyncRuns.startedAt))
      .limit(limit);
    return rows.map(toRun);
  }

  async settings(): Promise<KontorSettingsAnswer> {
    const autoSyncHours = await this.autoSyncHours();
    let nextAutoSync: string | null = null;
    if (autoSyncHours) {
      const last = await this.lastStart();
      nextAutoSync = new Date(
        Math.max(
          Date.now(),
          (last?.getTime() ?? 0) + autoSyncHours * 3_600_000,
        ),
      ).toISOString();
    }
    return { autoSyncHours, nextAutoSync };
  }

  async setSettings(settings: KontorSettings): Promise<KontorSettingsAnswer> {
    await this.db
      .insert(kontorSettings)
      .values({ id: 1, autoSyncHours: settings.autoSyncHours })
      .onConflictDoUpdate({
        target: kontorSettings.id,
        set: { autoSyncHours: settings.autoSyncHours },
      });
    return this.settings();
  }

  /** Starts a changes run when automatic syncs are on and one is due. */
  async autoSync(): Promise<void> {
    try {
      if (this.running || !this.config.get('KONTOR_API_KEY')) return;
      const hours = await this.autoSyncHours();
      if (!hours) return;
      const last = await this.lastStart();
      if (last && Date.now() - last.getTime() < hours * 3_600_000) return;
      await this.start('changes', 'auto');
    } catch (error) {
      if (error instanceof ConflictException) return;
      this.logger.error(`Automatic Kontor sync failed: ${message(error)}`);
    }
  }

  /** Waits for the running sync to end (for tests). */
  async idle(): Promise<void> {
    await this.running;
  }

  private async autoSyncHours(): Promise<number | null> {
    const [row] = await this.db.select().from(kontorSettings);
    return row?.autoSyncHours ?? null;
  }

  private async lastStart(): Promise<Date | null> {
    const [row] = await this.db
      .select({ startedAt: kontorSyncRuns.startedAt })
      .from(kontorSyncRuns)
      .orderBy(desc(kontorSyncRuns.startedAt))
      .limit(1);
    return row?.startedAt ?? null;
  }

  private async execute(run: KontorSyncRunRow): Promise<void> {
    const progress: Progress = {
      id: run.id,
      phase: 'manufacturers',
      done: 0,
      total: 0,
      detail: null,
      phaseStartedAt: new Date(),
      stepStartedAt: null,
      counts: {},
      problems: [],
      writtenAt: 0,
    };
    try {
      // A changes run reads only what changed since the last run, unless no
      // product is linked to any of Kontor's categories here (they were all
      // made again, as after migration 0031): then it reads every article,
      // so the links come back without waiting for someone to run a full
      // sync. It still makes nothing inactive.
      const cursor =
        run.kind === 'changes' && !(await this.kontorLinksMissing())
          ? await this.lastCursor()
          : null;
      // Manufacturers first: products name theirs by Kontor id.
      const made = await this.manufacturerSync.sync(null);
      progress.counts.manufacturers =
        made.counts.new + made.counts.renamed + made.counts.returned;
      this.checkStop();

      const articles = await this.read(progress, cursor);
      const keys = await this.writeProducts(progress, articles);
      // A full read with nothing at all is more likely a Kontor problem
      // than every product gone: nothing is made inactive then.
      if (run.kind === 'full' && articles.size > 0) {
        await this.markRemoved(progress, keys);
      }
      await this.syncImages(progress);

      await this.db
        .update(kontorSyncRuns)
        .set({
          status: 'done',
          finishedAt: new Date(),
          cursor: highestUpdate(articles) ?? cursor,
          ...state(progress),
        })
        .where(stillRunning(run.id));
    } catch (error) {
      if (error instanceof Lost) {
        this.logger.warn(
          'A Kontor sync stopped: its run was closed meanwhile (stopped by hand, or found unstamped after the API paused too long)',
        );
        return;
      }
      const stopped = error instanceof Stopped;
      if (!stopped) {
        this.logger.error(`Kontor product sync failed: ${message(error)}`);
      }
      await this.db
        .update(kontorSyncRuns)
        .set({
          status: stopped ? 'stopped' : 'failed',
          error: stopped ? null : message(error),
          finishedAt: new Date(),
          ...state(progress),
        })
        .where(stillRunning(run.id))
        .catch((writeError: unknown) =>
          this.logger.error(`Could not end the sync: ${message(writeError)}`),
        );
    }
  }

  /**
   * Whether Kontor's categories exist here but no product is linked to any
   * of them: the links need every article read again.
   */
  private async kontorLinksMissing(): Promise<boolean> {
    const { rows } = await this.db.execute<{ missing: boolean }>(sql`
      select exists (
        select 1 from categories where kontor_category_id is not null
      ) and not exists (
        select 1 from product_categories link
        join categories category on category.id = link.category_id
        where category.kontor_category_id is not null
      ) as missing
    `);
    const missing = rows[0]?.missing ?? false;
    if (missing) {
      this.logger.log(
        'No product is linked to Kontor’s categories: this changes run reads every article',
      );
    }
    return missing;
  }

  /** The cursor of the last good run: where a changes run starts. */
  private async lastCursor(): Promise<string | null> {
    const [row] = await this.db
      .select({ cursor: kontorSyncRuns.cursor })
      .from(kontorSyncRuns)
      .where(
        and(
          eq(kontorSyncRuns.status, 'done'),
          isNotNull(kontorSyncRuns.cursor),
        ),
      )
      .orderBy(desc(kontorSyncRuns.startedAt))
      .limit(1);
    return row?.cursor ?? null;
  }

  /** Every article Kontor sends, by lower-case article number. */
  private async read(
    progress: Progress,
    updateFrom: string | null,
  ): Promise<Map<string, KontorArticle>> {
    enterPhase(progress, 'reading');
    const articles = new Map<string, KontorArticle>();
    for (const [index, shopType] of SHOP_TYPES.entries()) {
      progress.detail = `${shopType} (${index + 1} of ${SHOP_TYPES.length})`;
      progress.done = 0;
      progress.total = 0;
      for (let skip = 0; ;) {
        this.checkStop();
        // Kontor takes up to a minute a page: the admin counts the wait.
        progress.stepStartedAt = new Date();
        await this.save(progress, true);
        const page = await this.kontor.products({
          shopType,
          skip,
          take: PAGE_SIZE,
          updateFrom,
        });
        progress.stepStartedAt = null;
        if (page.totalCount !== null) progress.total = page.totalCount;
        if (page.rows === 0) break;
        skip += page.rows;
        for (const problem of page.problems) addProblem(progress, problem);
        for (const product of page.products) {
          const key = product.sku.toLowerCase();
          const article = articles.get(key) ?? {};
          // A repeated article number keeps its first row.
          if (!article[shopType]) article[shopType] = product;
          articles.set(key, article);
        }
        progress.done = skip;
        progress.total = Math.max(progress.total, skip);
        await this.save(progress, true);
        if (page.rows < PAGE_SIZE) break;
      }
    }
    return articles;
  }

  /**
   * Adds or updates every article's product, its manufacturer and its
   * links to Kontor's categories (links to categories made here stay).
   * Answers the article numbers as the database lowers them (as its unique
   * index does; JavaScript's lowering differs for a few letters).
   */
  private async writeProducts(
    progress: Progress,
    articles: Map<string, KontorArticle>,
  ): Promise<Set<string>> {
    const dbKeys = new Set<string>();
    enterPhase(progress, 'products');
    progress.total = articles.size;
    await this.save(progress, true);
    const lookups = await this.lookups();
    const unknownManufacturers = new Set<string>();
    const keys = [...articles.keys()];
    for (let i = 0; i < keys.length; i += BATCH) {
      this.checkStop();
      const batch = keys.slice(i, i + BATCH);
      await this.db.transaction(async (tx) => {
        const lowered = await tx.execute<{ key: string; db: string }>(sql`
          select t.key, lower(t.sku) as db
          from (values ${sql.join(
            batch.map((key) => sql`(${key}, ${skuOf(articles.get(key)!)})`),
            sql`, `,
          )}) as t(key, sku)`);
        const dbKey = new Map(lowered.rows.map((row) => [row.key, row.db]));
        for (const key of dbKey.values()) dbKeys.add(key);
        const current = await tx
          .select({ row: products, key: sql<string>`lower(${products.sku})` })
          .from(products)
          .where(inArray(sql`lower(${products.sku})`, [...dbKey.values()]))
          .for('update');
        const byKey = new Map(current.map(({ row, key }) => [key, row]));
        const links = await this.kontorLinks(
          tx,
          current.map(({ row }) => row.id),
        );
        for (const key of batch) {
          const here = byKey.get(dbKey.get(key)!);
          const plan = planKontorProduct(articles.get(key)!, lookups, here);
          if (plan.unknownManufacturer) {
            unknownManufacturers.add(plan.unknownManufacturer);
          }
          let id: string;
          if (!here) {
            [{ id }] = await tx
              .insert(products)
              .values(plan.columns)
              .returning({ id: products.id });
            count(progress, 'added');
          } else {
            id = here.id;
            const linked = links.get(id) ?? [];
            const same =
              hasColumns(here, plan.columns) &&
              sameIds(linked, plan.categoryIds);
            if (same) count(progress, 'unchanged');
            else {
              await tx
                .update(products)
                .set({
                  ...plan.columns,
                  // Kontor changed its images: try every file again.
                  ...(sameFiles(here.kontorImages, plan.columns.kontorImages)
                    ? {}
                    : { kontorImageSkips: null }),
                })
                .where(eq(products.id, id));
              count(progress, here.inKontor === false ? 'back' : 'updated');
            }
          }
          await setKontorLinks(tx, id, plan.categoryIds);
        }
      });
      progress.done = Math.min(i + BATCH, keys.length);
      await this.save(progress);
    }
    if (unknownManufacturers.size > 0) {
      addProblem(
        progress,
        `Manufacturers Kontor named but didn't send: ${[...unknownManufacturers].slice(0, 20).join(', ')}`,
      );
    }
    return dbKeys;
  }

  /** Makes the Kontor products Kontor no longer has inactive. */
  private async markRemoved(progress: Progress, keys: Set<string>) {
    const gone = await this.db
      .update(products)
      .set({ active: false, inKontor: false })
      .where(
        and(
          eq(products.inKontor, true),
          notInArray(sql`lower(${products.sku})`, [...keys]),
        ),
      )
      .returning({ id: products.id });
    progress.counts.madeInactive = gone.length;
    await this.save(progress, true);
  }

  /**
   * Every Kontor product whose images here differ from its Kontor files
   * (changed in Kontor, or failed before) gets them. When downloads keep
   * failing (Kontor's image server not answering), the rest is left for the
   * next sync.
   */
  private async syncImages(progress: Progress) {
    enterPhase(progress, 'images');
    // Its Kontor files but the ones that can never be taken, in order.
    const result = await this.db.execute<{
      id: string;
      sku: string;
      files: string[];
    }>(sql`
      with wanted as (
        select p.id, p.sku, array(
          select f.file
          from unnest(p.kontor_images) with ordinality as f(file, n)
          where not exists (
            select from jsonb_array_elements(coalesce(p.kontor_image_skips, '[]')) s
            where s->>'file' = f.file
          )
          order by f.n
        ) as files
        from ${products} p
        where p.kontor_images is not null
      )
      select w.id, w.sku, w.files
      from wanted w
      left join lateral (
        select array_agg(i.kontor_file order by i.position) as files
        from ${productImages} i
        where i.product_id = w.id
      ) here on true
      where w.files is distinct from coalesce(here.files, '{}')
      order by w.sku`);
    const work = result.rows;
    progress.done = 0;
    progress.total = work.length;
    await this.save(progress, true);
    let failuresInARow = 0;
    let lastFailure = '';
    let serverDown = false;
    const limits = {
      image: limiter(IMAGES_IN_FLIGHT),
      download: limiter(DOWNLOADS_AT_ONCE),
      upload: limiter(UPLOADS_AT_ONCE),
      memory: budget(IMAGE_BYTES_AT_ONCE),
    };
    const load = async (file: string) => {
      // Stop ends the files still waiting too, not only the next products.
      this.checkStop();
      if (serverDown)
        throw new Error('not tried: the image server isn’t answering');
      try {
        const buffer = await this.loadImage(file);
        failuresInARow = 0;
        return buffer;
      } catch (error) {
        if (error instanceof Unreachable) {
          lastFailure = error.message;
          failuresInARow++;
          if (failuresInARow >= SERVER_DOWN_AFTER) serverDown = true;
        }
        throw error;
      }
    };
    let next = 0;
    const worker = async () => {
      while (next < work.length && !serverDown) {
        this.checkStop();
        const { id, sku, files } = work[next++];
        try {
          const result = await this.images.syncFromKontor(
            id,
            files,
            load,
            limits,
          );
          count(progress, 'imagesAdded', result.added);
          count(progress, 'imagesRemoved', result.removed);
          // Files cut short by Stop aren't problems: the run ends here.
          this.checkStop();
          for (const problem of result.problems) {
            count(progress, 'imageProblems');
            addProblem(progress, `${sku}: ${problem}`);
          }
          // Not fetched again until Kontor's list changes; the admin lists
          // them (with why) until then.
          const unusable: KontorImageSkip[] = result.failed
            .filter((each) => isUnusable(each.error))
            .map((each) => ({
              file: each.file,
              reason: skipReason(each.error),
            }));
          if (unusable.length > 0) {
            await this.db
              .update(products)
              .set({
                kontorImageSkips: sql`coalesce(${products.kontorImageSkips}, '[]'::jsonb) || ${JSON.stringify(unusable)}::jsonb`,
              })
              .where(eq(products.id, id));
          }
        } catch (error) {
          if (error instanceof Stopped || error instanceof Lost) throw error;
          count(progress, 'imageProblems');
          addProblem(progress, `${sku}: ${message(error)}`);
        }
        progress.done++;
        await this.save(progress);
      }
    };
    await Promise.all(Array.from({ length: IMAGE_PRODUCTS_AT_ONCE }, worker));
    if (serverDown) {
      addProblem(
        progress,
        `Kontor’s image server stopped serving images (${SERVER_DOWN_AFTER} downloads in a row failed; the last: ${lastFailure}): the images of ${work.length - progress.done} products are left for the next sync.`,
      );
    }
  }

  /** Reads one of Kontor's image files. */
  private async loadImage(file: string): Promise<Buffer> {
    const base =
      this.config.get<string>('KONTOR_IMAGES_URL') || DEFAULT_IMAGES_URL;
    const url = `${base.replace(/\/?$/, '/')}${encodeURIComponent(file)}`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
      });
    } catch (error) {
      // No answer at all (a refused connection, a timeout).
      throw new Unreachable(message(error));
    }
    if (!response.ok) {
      await response.body?.cancel();
      // Not on the server (lasting), or the server refusing (tried again).
      const gone = [403, 404, 410].includes(response.status);
      throw gone
        ? new Unusable(
            response.status === 403
              ? 'Kontor’s image server refuses this file (HTTP 403)'
              : `not on Kontor’s image server (HTTP ${response.status})`,
          )
        : new Unreachable(`HTTP ${response.status}`);
    }
    const size = Number(response.headers.get('content-length'));
    if (size > PRODUCT_IMAGE_MAX_BYTES) {
      await response.body?.cancel();
      throw new Unusable(
        `larger than ${PRODUCT_IMAGE_MAX_BYTES / 1024 / 1024} MB`,
      );
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > PRODUCT_IMAGE_MAX_BYTES) {
      throw new Unusable(
        `larger than ${PRODUCT_IMAGE_MAX_BYTES / 1024 / 1024} MB`,
      );
    }
    return buffer;
  }

  private async lookups() {
    const makers = await this.db
      .select({ id: manufacturers.id, kontorId: manufacturers.kontorId })
      .from(manufacturers);
    const cats = await this.db
      .select({ id: categories.id, kontorId: categories.kontorCategoryId })
      .from(categories)
      .where(isNotNull(categories.kontorCategoryId));
    const byKontor = new Map<string, string[]>();
    for (const category of cats) {
      const key = category.kontorId!.toLowerCase();
      byKontor.set(key, [...(byKontor.get(key) ?? []), category.id]);
    }
    return {
      manufacturers: new Map(makers.map((m) => [m.kontorId, m.id])),
      categories: byKontor,
    };
  }

  /** The products' links to Kontor's categories. */
  private async kontorLinks(
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    productIds: string[],
  ): Promise<Map<string, string[]>> {
    const links = new Map<string, string[]>();
    if (productIds.length === 0) return links;
    const rows = await tx
      .select({
        productId: productCategories.productId,
        categoryId: productCategories.categoryId,
      })
      .from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(
        and(
          inArray(productCategories.productId, productIds),
          isNotNull(categories.kontorCategoryId),
        ),
      );
    for (const row of rows) {
      links.set(row.productId, [
        ...(links.get(row.productId) ?? []),
        row.categoryId,
      ]);
    }
    return links;
  }

  private checkStop() {
    if (this.lost) throw new Lost();
    if (this.stopRequested) throw new Stopped();
  }

  /** Writes the progress, at most once a second unless `now`. */
  private async save(progress: Progress, now = false) {
    if (!now && Date.now() - progress.writtenAt < PROGRESS_EVERY_MS) return;
    progress.writtenAt = Date.now();
    const written = await this.db
      .update(kontorSyncRuns)
      .set(state(progress))
      .where(stillRunning(progress.id))
      .returning({ id: kontorSyncRuns.id });
    if (written.length === 0) this.lost = true;
  }
}

/** Makes a product's links to Kontor's categories exactly `ids`. */
async function setKontorLinks(
  tx: Parameters<Parameters<Db['transaction']>[0]>[0],
  productId: string,
  ids: string[],
) {
  const kontorCategories = tx
    .select({ id: categories.id })
    .from(categories)
    .where(isNotNull(categories.kontorCategoryId));
  await tx
    .delete(productCategories)
    .where(
      and(
        eq(productCategories.productId, productId),
        inArray(productCategories.categoryId, kontorCategories),
        ids.length > 0
          ? notInArray(productCategories.categoryId, ids)
          : undefined,
      ),
    );
  if (ids.length > 0) {
    await tx
      .insert(productCategories)
      .values(ids.map((categoryId) => ({ productId, categoryId })))
      .onConflictDoNothing();
  }
}

/** The run's row while it is still running (not closed meanwhile). */
function stillRunning(id: string) {
  return and(eq(kontorSyncRuns.id, id), eq(kontorSyncRuns.status, 'running'));
}

function alreadyRunning(maybeCutOff: boolean) {
  return new ConflictException(
    maybeCutOff
      ? 'A Kontor sync is marked running but hasn’t moved lately (the API may have restarted): it is closed within two minutes, then you can start one'
      : 'A Kontor sync is already running',
  );
}

function state(progress: Progress) {
  return {
    phase: progress.phase,
    done: progress.done,
    total: progress.total,
    detail: progress.detail,
    phaseStartedAt: progress.phaseStartedAt,
    stepStartedAt: progress.stepStartedAt,
    counts: progress.counts as Record<string, number>,
    problems: progress.problems,
  };
}

function enterPhase(progress: Progress, phase: KontorSyncRun['phase']) {
  progress.phase = phase;
  progress.done = 0;
  progress.total = 0;
  progress.detail = null;
  progress.phaseStartedAt = new Date();
  progress.stepStartedAt = null;
}

function count(progress: Progress, key: keyof KontorSyncCounts, by = 1) {
  progress.counts[key] = (progress.counts[key] ?? 0) + by;
}

function addProblem(progress: Progress, problem: string) {
  if (progress.problems.length < KONTOR_SYNC_PROBLEMS_MAX) {
    progress.problems.push(problem);
  }
}

/** An article's number as Kontor sends it (from any of its rows). */
function skuOf(article: KontorArticle): string {
  return (article.B2C ?? article.B2B ?? article.EDU)!.sku;
}

function sameFiles(a: string[] | null, b: string[] | null): boolean {
  if (!a || !b) return a === b;
  return a.length === b.length && a.every((file, i) => file === b[i]);
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.toSorted().every((id, i) => id === b[i]);
}

/** The latest Updatedatum read (Kontor's own clock, as sent). */
function highestUpdate(articles: Map<string, KontorArticle>): string | null {
  let highest: string | null = null;
  for (const article of articles.values()) {
    for (const row of Object.values(article)) {
      if (row?.updatedAt && (!highest || row.updatedAt > highest)) {
        highest = row.updatedAt;
      }
    }
  }
  return highest;
}

/**
 * Why a file is left out, as the admin lists it: image processing's own
 * words are meant for someone uploading, so a file it can't read says so.
 */
function skipReason(error: unknown): string {
  if (error instanceof UnsupportedMediaTypeException) {
    return 'not a JPEG, PNG, WebP or SVG picture (or a broken one)';
  }
  return message(error);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toRun(row: KontorSyncRunRow): KontorSyncRun {
  return {
    id: row.id,
    kind: row.kind as KontorSyncRun['kind'],
    trigger: row.trigger as KontorSyncRun['trigger'],
    status: row.status as KontorSyncRun['status'],
    phase: row.phase as KontorSyncRun['phase'],
    done: row.done,
    total: row.total,
    detail: row.detail,
    phaseStartedAt: row.phaseStartedAt?.toISOString() ?? null,
    stepStartedAt: row.stepStartedAt?.toISOString() ?? null,
    counts: row.counts,
    problems: row.problems,
    error: row.error,
    serverTime: new Date().toISOString(),
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
