import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageDisk } from '@nestjs/storage';
import { InjectDrizzle } from '@nestjs/drizzle';
import type {
  WordPressCategorySendPreview,
  WordPressCategorySendResult,
} from '@ecomshop/shared';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, shopWordPressCategories } from '../db/schema.js';
import {
  WOOCOMMERCE_BATCH_MAX,
  WooCommerceClient,
  type WooCategoryWrite,
  type WooCommerceSite,
} from './woocommerce.client.js';
import {
  categorySendFingerprint,
  planWordPressCategorySend,
  type CategorySendPlan,
  type CategoryLink,
} from './wordpress-category-send-plan.js';
import { WordPressConnectionsService } from './wordpress-connections.service.js';
import { isLocalAddress, wordpressWriteAccess } from './wordpress-writes.js';

/**
 * How long a send may take, from the request's start (reading WooCommerce
 * included): the admin waits behind Cloudflare, which gives up at 100 s.
 * Each batch gets only the time left; what's done is kept, and sending
 * again does the rest.
 */
const SEND_DEADLINE_MS = 85_000;
/** A batch isn't started with less time than this left. */
const MIN_BATCH_MS = 10_000;
/** The most a batch may take (WooCommerce writes slowly). */
const BATCH_TIMEOUT_MS = 60_000;

/**
 * Categories a batch call takes: fewer when pictures go with them, since
 * WordPress fetches each one during the call.
 */
const batchSize = (items: Array<{ image: unknown }>) =>
  items.some((item) => item.image) ? 10 : WOOCOMMERCE_BATCH_MAX;

const chunks = <T>(items: T[], size = WOOCOMMERCE_BATCH_MAX) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, n) =>
    items.slice(n * size, (n + 1) * size),
  );

/** Read everything a plan needs: ours, our links, WooCommerce's. */
type Reading = {
  plan: CategorySendPlan;
  links: CategoryLink[];
  /** WooCommerce's list came back short (changed while reading). */
  short: boolean;
};

/**
 * Sends a shop's categories to its WooCommerce site: a preview of what a
 * send would do, and the send, which goes ahead only when its own plan is
 * the preview's (`fingerprint`). Links to WooCommerce's categories are
 * kept in `shop_wordpress_categories`, saved as each batch answers, so a
 * send cut short loses nothing.
 */
@Injectable()
export class WordPressCategorySendService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly connections: WordPressConnectionsService,
    private readonly woocommerce: WooCommerceClient,
    private readonly config: ConfigService,
    private readonly disk: StorageDisk,
  ) {}

  async preview(shopId: string): Promise<WordPressCategorySendPreview> {
    const site = await this.connections.site(shopId);
    const { plan, short } = await this.read(shopId, site);
    return {
      items: plan.items,
      counts: plan.counts,
      leftAlone: plan.leftAlone,
      blockers: blockers(plan, short),
      warnings: plan.warnings,
      forgotten: plan.staleLinks.length,
      writeAccess: this.access(site),
      fingerprint: categorySendFingerprint(plan),
    };
  }

  async send(
    shopId: string,
    fingerprint: string,
  ): Promise<WordPressCategorySendResult> {
    const deadline = Date.now() + SEND_DEADLINE_MS;
    const site = await this.connections.site(shopId);
    if (this.access(site) === 'off') {
      throw new ForbiddenException(
        'Writing to WordPress is turned off here: only the live API (WORDPRESS_WRITES=on) or a .local test site may',
      );
    }
    // One send per shop at a time: the lock lasts as long as this
    // transaction, which writes nothing itself (links are saved outside it,
    // batch by batch, so they stay when a send is cut short).
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtext(${`wordpress-categories:${shopId}`})) as locked`,
      );
      if (!rows[0]?.locked) {
        throw new ConflictException(
          'Categories are already being sent to this shop’s WordPress site',
        );
      }
      const { plan, links, short } = await this.read(shopId, site);
      if (categorySendFingerprint(plan) !== fingerprint) {
        throw new ConflictException(
          'The categories here or in WooCommerce changed since the preview: check what a send would do again',
        );
      }
      const blocked = blockers(plan, short);
      if (blocked.length) throw new ConflictException(blocked[0]);
      return this.apply(shopId, site, plan, links, deadline);
    });
  }

  private access(site: WooCommerceSite) {
    return wordpressWriteAccess(site.url, {
      get: (name) => this.config.get<string>(name),
    });
  }

  private async read(shopId: string, site: WooCommerceSite): Promise<Reading> {
    const woo = await this.woocommerce.categories(site);
    const [ours, links] = await Promise.all([
      this.db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          position: categories.position,
          name: categories.name,
          slug: categories.slug,
          active: categories.active,
          imageKey: categories.imageKey,
        })
        .from(categories)
        .where(eq(categories.shopId, shopId)),
      this.db
        .select({
          wooId: shopWordPressCategories.wooId,
          categoryId: shopWordPressCategories.categoryId,
          imageKey: shopWordPressCategories.imageKey,
        })
        .from(shopWordPressCategories)
        .where(
          and(
            eq(shopWordPressCategories.shopId, shopId),
            // Only this site's: another address's ids mean other categories.
            eq(shopWordPressCategories.siteUrl, site.url),
          ),
        ),
    ]);
    // WordPress fetches each picture from its address, and refuses a local
    // one (development's localhost): pictures are left out then.
    const pictured = ours.find((c) => c.imageKey);
    const localPictures =
      !!pictured?.imageKey && isLocalAddress(this.disk.url(pictured.imageKey));
    const plan = planWordPressCategorySend({
      categories: ours.map(({ imageKey, ...category }) => ({
        ...category,
        image:
          imageKey && !localPictures
            ? { key: imageKey, url: this.disk.url(imageKey) }
            : null,
      })),
      wooCategories: woo.items,
      links,
    });
    if (localPictures) {
      plan.warnings.push(
        'Pictures aren’t sent: they’re served from a local address, which WordPress refuses to fetch from.',
      );
    }
    return { plan, links, short: woo.items.length < woo.total };
  }

  /** Forgets the links to these WooCommerce ids on this site. */
  private async forget(
    shopId: string,
    site: WooCommerceSite,
    wooIds: number[],
  ) {
    await this.db
      .delete(shopWordPressCategories)
      .where(
        and(
          eq(shopWordPressCategories.shopId, shopId),
          eq(shopWordPressCategories.siteUrl, site.url),
          inArray(shopWordPressCategories.wooId, wooIds),
        ),
      );
  }

  /** Does what the plan says, batch by batch, saving links as it goes. */
  private async apply(
    shopId: string,
    site: WooCommerceSite,
    plan: CategorySendPlan,
    links: CategoryLink[],
    deadline: number,
  ): Promise<WordPressCategorySendResult> {
    const result: WordPressCategorySendResult = {
      created: 0,
      updated: 0,
      linked: 0,
      deleted: 0,
      problems: [],
      stopped: null,
    };
    const stale = new Set(plan.staleLinks);
    const wooOf = new Map<string, number>();
    for (const link of links) {
      if (link.categoryId && !stale.has(link.wooId)) {
        wooOf.set(link.categoryId, link.wooId);
      }
    }
    const parentOf = (parentId: string | null) =>
      parentId === null ? 0 : wooOf.get(parentId);
    const left = () => deadline - Date.now();
    const batchTime = () => ({
      timeoutMs: Math.min(BATCH_TIMEOUT_MS, left() - 2_000),
    });
    const timeUp = () => {
      if (left() >= MIN_BATCH_MS) return false;
      result.stopped =
        'Time ran out before the end: what was sent is kept; send again to do the rest.';
      return true;
    };
    const link = async (
      rows: Array<{ id: string; wooId: number; imageKey?: string | null }>,
    ) => {
      if (!rows.length) return;
      await this.db
        .insert(shopWordPressCategories)
        .values(
          rows.map(({ id, wooId, imageKey }) => ({
            shopId,
            siteUrl: site.url,
            wooId,
            categoryId: id,
            imageKey: imageKey ?? null,
          })),
        )
        .onConflictDoNothing();
      for (const { id, wooId } of rows) wooOf.set(id, wooId);
    };

    try {
      // Links saved for another address (a send still running when the
      // address changed) are forgotten, as are those to categories gone.
      await this.db
        .delete(shopWordPressCategories)
        .where(
          and(
            eq(shopWordPressCategories.shopId, shopId),
            ne(shopWordPressCategories.siteUrl, site.url),
          ),
        );
      if (plan.staleLinks.length) {
        await this.forget(shopId, site, plan.staleLinks);
      }
      await link(plan.links);
      // Those also changed count as updated, as the preview shows them.
      const changing = new Set(plan.updates.map((c) => c.id));
      result.linked = plan.links.filter((l) => !changing.has(l.id)).length;

      // Creates, a level at a time: a child needs its parent's new id.
      const depths = [...new Set(plan.creates.map((c) => c.path.length))].sort(
        (a, b) => a - b,
      );
      creating: for (const depth of depths) {
        const ready = plan.creates.filter((c) => {
          if (c.path.length !== depth) return false;
          if (parentOf(c.parentId) !== undefined) return true;
          result.problems.push({
            path: c.path,
            message: 'Not created: its parent wasn’t created',
          });
          return false;
        });
        for (const chunk of chunks(ready, batchSize(ready))) {
          if (timeUp()) break creating;
          const outcome = await this.woocommerce.batchCategories(
            site,
            {
              create: chunk.map((c): WooCategoryWrite => ({
                name: c.name,
                slug: c.slug,
                parent: parentOf(c.parentId) as number,
                menu_order: c.position,
                ...(c.image && { image: { src: c.image.url } }),
              })),
            },
            batchTime(),
          );
          const made: Array<{
            id: string;
            wooId: number;
            imageKey: string | null;
          }> = [];
          outcome.create.forEach((answer, n) => {
            if ('id' in answer)
              made.push({
                id: chunk[n].id,
                wooId: answer.id,
                imageKey: chunk[n].image?.key ?? null,
              });
            else
              result.problems.push({
                path: chunk[n].path,
                message: answer.error,
              });
          });
          await link(made);
          result.created += made.length;
        }
      }

      // Changes, parents first (WordPress breaks a loop it sees otherwise).
      if (!result.stopped) {
        const ready = plan.updates.filter((c) => {
          if (parentOf(c.parentId) !== undefined) return true;
          result.problems.push({
            path: c.path,
            message: 'Not changed: its new parent wasn’t created',
          });
          return false;
        });
        for (const chunk of chunks(ready, batchSize(ready))) {
          if (timeUp()) break;
          const outcome = await this.woocommerce.batchCategories(
            site,
            {
              update: chunk.map((c) => ({
                id: c.wooId,
                name: c.name,
                parent: parentOf(c.parentId) as number,
                menu_order: c.position,
                ...(c.image && { image: { src: c.image.url } }),
              })),
            },
            batchTime(),
          );
          const pictured: Array<{ wooId: number; key: string }> = [];
          outcome.update.forEach((answer, n) => {
            if ('id' in answer) {
              result.updated++;
              const image = chunk[n].image;
              if (image)
                pictured.push({ wooId: chunk[n].wooId, key: image.key });
            } else
              result.problems.push({
                path: chunk[n].path,
                message: answer.error,
              });
          });
          for (const { wooId, key } of pictured) {
            await this.db
              .update(shopWordPressCategories)
              .set({ imageKey: key })
              .where(
                and(
                  eq(shopWordPressCategories.shopId, shopId),
                  eq(shopWordPressCategories.siteUrl, site.url),
                  eq(shopWordPressCategories.wooId, wooId),
                ),
              );
          }
        }
      }

      // Deletions last: their children here may have moved out first.
      if (!result.stopped) {
        for (const chunk of chunks(plan.deletes)) {
          if (timeUp()) break;
          const outcome = await this.woocommerce.batchCategories(
            site,
            { delete: chunk.map((c) => c.wooId) },
            batchTime(),
          );
          const gone: number[] = [];
          outcome.delete.forEach((answer, n) => {
            if ('id' in answer) gone.push(chunk[n].wooId);
            else
              result.problems.push({
                path: chunk[n].path,
                message: answer.error,
              });
          });
          if (gone.length) await this.forget(shopId, site, gone);
          result.deleted += gone.length;
        }
      }
    } catch (error) {
      // WooCommerce failed (or didn't answer) mid-way: what's done stays.
      if (!(error instanceof HttpException) || error.getStatus() !== 502) {
        throw error;
      }
      result.stopped = `${error.message}. What was sent before is kept; send again to do the rest.`;
    }
    return result;
  }
}

/** The plan's blockers, and one when WooCommerce's list came back short. */
function blockers(plan: CategorySendPlan, short: boolean): string[] {
  return short
    ? [
        'WooCommerce’s categories changed while they were read: check again before sending.',
        ...plan.blockers,
      ]
    : plan.blockers;
}
