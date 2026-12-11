import {
  ConflictException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  KONTOR_SYNC_PROBLEMS_MAX,
  PRODUCT_IMAGE_MAX_BYTES,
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

type Db = NodePgDatabase;

/** Articles per page from Kontor (its most is 2000). */
const PAGE_SIZE = 2000;
/** Products written per transaction. */
const BATCH = 200;
/** Image downloads at once. */
const IMAGE_CONCURRENCY = 4;
// Kontor's image server can take half a minute for one file.
const IMAGE_TIMEOUT_MS = 60_000;
const DEFAULT_IMAGES_URL = 'https://daten.3ag.ch/images/';
/** Downloads in a row that get no answer before the image step gives up. */
const SERVER_DOWN_AFTER = 20;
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
/** An image download that got no answer from the server. */
class Unreachable extends Error {}

/** A running sync's state, kept in memory and written to its row. */
type Progress = {
  id: string;
  phase: KontorSyncRun['phase'];
  done: number;
  total: number;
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
    await this.closeAbandoned();
    let row: KontorSyncRunRow;
    try {
      [row] = await this.db
        .insert(kontorSyncRuns)
        .values({ kind, trigger })
        .returning();
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        throw new ConflictException('A Kontor sync is already running');
      }
      throw error;
    }
    this.stopRequested = false;
    const id = row.id;
    const heartbeat = setInterval(() => {
      this.db
        .update(kontorSyncRuns)
        .set({ heartbeatAt: new Date() })
        .where(
          and(eq(kontorSyncRuns.id, id), eq(kontorSyncRuns.status, 'running')),
        )
        .catch((error: unknown) =>
          this.logger.warn(`Kontor sync heartbeat failed: ${message(error)}`),
        );
    }, HEARTBEAT_MS);
    heartbeat.unref();
    this.running = this.execute(row).finally(() => {
      clearInterval(heartbeat);
      this.running = null;
    });
    return toRun(row);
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
      counts: {},
      problems: [],
      writtenAt: 0,
    };
    try {
      const cursor = run.kind === 'changes' ? await this.lastCursor() : null;
      // Manufacturers first: products name theirs by Kontor id.
      const made = await this.manufacturerSync.sync(null);
      progress.counts.manufacturers =
        made.counts.new + made.counts.renamed + made.counts.returned;
      this.checkStop();

      const articles = await this.read(progress, cursor);
      await this.writeProducts(progress, articles);
      // A full read with nothing at all is more likely a Kontor problem
      // than every product gone: nothing is made inactive then.
      if (run.kind === 'full' && articles.size > 0) {
        await this.markRemoved(progress, new Set(articles.keys()));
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
        .where(eq(kontorSyncRuns.id, run.id));
    } catch (error) {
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
        .where(eq(kontorSyncRuns.id, run.id))
        .catch((writeError: unknown) =>
          this.logger.error(`Could not end the sync: ${message(writeError)}`),
        );
    }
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
    progress.phase = 'products';
    const articles = new Map<string, KontorArticle>();
    let read = 0;
    for (const shopType of SHOP_TYPES) {
      for (let skip = 0; ;) {
        this.checkStop();
        const page = await this.kontor.products({
          shopType,
          skip,
          take: PAGE_SIZE,
          updateFrom,
        });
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
        read += page.rows;
        progress.done = read;
        await this.save(progress);
        if (page.rows < PAGE_SIZE) break;
      }
    }
    return articles;
  }

  /**
   * Adds or updates every article's product, its manufacturer and its
   * links to Kontor's categories (links to categories made here stay).
   * Answers the products with Kontor's image files, for the image step.
   */
  private async writeProducts(
    progress: Progress,
    articles: Map<string, KontorArticle>,
  ): Promise<void> {
    progress.done = 0;
    progress.total = articles.size;
    await this.save(progress, true);
    const lookups = await this.lookups();
    const unknownManufacturers = new Set<string>();
    const unknownCategories = new Set<string>();
    const keys = [...articles.keys()];
    for (let i = 0; i < keys.length; i += BATCH) {
      this.checkStop();
      const batch = keys.slice(i, i + BATCH);
      await this.db.transaction(async (tx) => {
        const current = await tx
          .select()
          .from(products)
          .where(inArray(sql`lower(${products.sku})`, batch))
          .for('update');
        const byKey = new Map(
          current.map((row) => [row.sku.toLowerCase(), row]),
        );
        const links = await this.kontorLinks(
          tx,
          current.map((row) => row.id),
        );
        for (const key of batch) {
          const here = byKey.get(key);
          const plan = planKontorProduct(articles.get(key)!, lookups, here);
          if (plan.unknownManufacturer) {
            unknownManufacturers.add(plan.unknownManufacturer);
          }
          for (const id of plan.unknownCategories) unknownCategories.add(id);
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
                .set(plan.columns)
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
    if (unknownCategories.size > 0) {
      addProblem(
        progress,
        `${unknownCategories.size} Kontor categories aren't here (in no shop, or the shop's categories aren't synced yet); products are left out of them.`,
      );
    }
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

  /** Brings each product's images in line with Kontor's files. */
  /**
   * Every Kontor product whose images here differ from its Kontor files
   * (changed in Kontor, or failed before) gets them. When downloads keep
   * failing (Kontor's image server not answering), the rest is left for the
   * next sync.
   */
  private async syncImages(progress: Progress) {
    progress.phase = 'images';
    const result = await this.db.execute<{
      id: string;
      sku: string;
      files: string[];
    }>(sql`
      select p.id, p.sku, p.kontor_images as files
      from ${products} p
      left join lateral (
        select array_agg(i.kontor_file order by i.position) as files
        from ${productImages} i
        where i.product_id = p.id
      ) here on true
      where p.kontor_images is not null
        and p.kontor_images is distinct from coalesce(here.files, '{}')
      order by p.sku`);
    const work = result.rows;
    progress.done = 0;
    progress.total = work.length;
    await this.save(progress, true);
    let failuresInARow = 0;
    let serverDown = false;
    const load = async (file: string) => {
      if (serverDown)
        throw new Error('not tried: the image server isn’t answering');
      try {
        const buffer = await this.loadImage(file);
        failuresInARow = 0;
        return buffer;
      } catch (error) {
        if (error instanceof Unreachable) {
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
          const result = await this.images.syncFromKontor(id, files, load);
          count(progress, 'imagesAdded', result.added);
          count(progress, 'imagesRemoved', result.removed);
          for (const problem of result.problems) {
            count(progress, 'imageProblems');
            addProblem(progress, `${sku}: ${problem}`);
          }
        } catch (error) {
          if (error instanceof Stopped) throw error;
          count(progress, 'imageProblems');
          addProblem(progress, `${sku}: ${message(error)}`);
        }
        progress.done++;
        await this.save(progress);
      }
    };
    await Promise.all(Array.from({ length: IMAGE_CONCURRENCY }, worker));
    if (serverDown) {
      addProblem(
        progress,
        `Kontor’s image server stopped answering (${SERVER_DOWN_AFTER} downloads in a row failed): the images of ${work.length - progress.done} products are left for the next sync.`,
      );
    }
  }

  /** Reads one of Kontor's image files. */
  private async loadImage(file: string): Promise<Buffer> {
    if (/\.svg$/i.test(file)) {
      throw new Error('SVG files aren’t taken (JPEG, PNG or WebP only)');
    }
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
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const size = Number(response.headers.get('content-length'));
    if (size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new Error('larger than 10 MB');
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > PRODUCT_IMAGE_MAX_BYTES) {
      throw new Error('larger than 10 MB');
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
    if (this.stopRequested) throw new Stopped();
  }

  /** Writes the progress, at most once a second unless `now`. */
  private async save(progress: Progress, now = false) {
    if (!now && Date.now() - progress.writtenAt < PROGRESS_EVERY_MS) return;
    progress.writtenAt = Date.now();
    await this.db
      .update(kontorSyncRuns)
      .set(state(progress))
      .where(eq(kontorSyncRuns.id, progress.id));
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

function state(progress: Progress) {
  return {
    phase: progress.phase,
    done: progress.done,
    total: progress.total,
    counts: progress.counts as Record<string, number>,
    problems: progress.problems,
  };
}

function count(progress: Progress, key: keyof KontorSyncCounts, by = 1) {
  progress.counts[key] = (progress.counts[key] ?? 0) + by;
}

function addProblem(progress: Progress, problem: string) {
  if (progress.problems.length < KONTOR_SYNC_PROBLEMS_MAX) {
    progress.problems.push(problem);
  }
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
    counts: row.counts,
    problems: row.problems,
    error: row.error,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
