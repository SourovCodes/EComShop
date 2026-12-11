import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  canManageShop,
  type KontorSendPreviewAnswer,
  type KontorSendResult,
} from '@ecomshop/shared';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AdminUser } from '../auth/auth.types.js';
import { categories, kontorCategoryBackups, shops } from '../db/schema.js';
import {
  type KontorSendWork,
  type SendLocalCategory,
  planKontorSend,
  sendChanges,
  sendFingerprint,
  sendMismatches,
} from './kontor-send-plan.js';
import { KontorClient } from './kontor.client.js';

/** New links per statement: well under PostgreSQL's 65535 parameters. */
const LINK_CHUNK = 1000;

/** 409 when the send differs from the preview, or something stops it. */
function checkSend(work: KontorSendWork, fingerprint: string): void {
  if (sendFingerprint(work) !== fingerprint) {
    throw new ConflictException(
      'Kontor or the categories changed since the preview. Look at it again, then send.',
    );
  }
  if (work.blockers.length > 0) {
    throw new ConflictException(work.blockers.join(' '));
  }
}

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Sending a shop's categories to Kontor: Kontor's tree for the shop is
 * replaced with this shop's (new, renamed, moved, and every category Kontor
 * has but this shop doesn't deleted there). Only the live API may write.
 */
@Injectable()
export class KontorCategorySendService {
  private readonly logger = new Logger(KontorCategorySendService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly kontor: KontorClient,
  ) {}

  /**
   * Reads Kontor's tree and works out what a send would change there. A
   * shop manager sees only their own shops' names in the warnings, and
   * may not send when a shop they don't manage shares the Kontor shop.
   */
  async preview(
    shopId: string,
    user: AdminUser,
  ): Promise<KontorSendPreviewAnswer> {
    const shop = await this.shop(this.db, shopId);
    const kontor = await this.kontor.categoriesAsSent(shop.kontorShopId);
    const work = planKontorSend(kontor, await this.local(this.db, shopId));
    const { tree: _tree, link: _link, ...plan } = work;
    const sharing = await this.sharing(this.db, shop, user);
    return {
      ...plan,
      warnings: [...plan.warnings, ...sharing.warnings],
      blockers: [...plan.blockers, ...sharing.blockers],
      kontorShopId: shop.kontorShopId,
      fingerprint: sendFingerprint(work),
      canSend: this.kontor.canWrite(),
    };
  }

  /**
   * Sends exactly what the preview showed (`fingerprint`; 409 when Kontor
   * or the tree changed since). Kontor's tree is first saved as a backup,
   * the shop's tree is locked while Kontor writes, and categories new in
   * Kontor keep the id they got there; if Kontor refuses, nothing changes
   * here. Kontor's tree is then read back and compared.
   */
  async send(
    shopId: string,
    fingerprint: string,
    user: AdminUser,
  ): Promise<KontorSendResult> {
    // The shop first, so an unknown or unlinked shop answers as the
    // preview does (404, 409) wherever this runs.
    const shop = await this.shop(this.db, shopId);
    const { blockers } = await this.sharing(this.db, shop, user);
    if (blockers.length > 0) throw new ForbiddenException(blockers.join(' '));
    if (!this.kontor.canWrite()) {
      throw new ForbiddenException(
        'Writing to Kontor is turned off here: only the live API may (NODE_ENV=production and KONTOR_WRITES=on)',
      );
    }
    const kontor = await this.kontor.categoriesAsSent(shop.kontorShopId);

    // Checked here too, so a refused send saves no backup; checked again
    // below with the tree locked.
    const before = planKontorSend(kontor, await this.local(this.db, shopId));
    checkSend(before, fingerprint);

    // Kontor's tree as it is, saved before the transaction (whose lock on
    // the shop would block this insert's foreign key check) and kept
    // whatever happens: a write Kontor took before failing has its backup.
    if (sendChanges(before)) {
      await this.db.insert(kontorCategoryBackups).values({
        shopId,
        kontorShopId: shop.kontorShopId,
        categories: kontor.map(({ sent: row }) => ({
          Katid: row.id,
          Katidparent: row.parentId,
          Katname: row.name,
        })),
      });
    }

    const sent = await this.db.transaction(async (tx) => {
      await tx
        .select({ id: shops.id })
        .from(shops)
        .where(eq(shops.id, shopId))
        .for('update');
      if ((await this.shop(tx, shopId)).kontorShopId !== shop.kontorShopId) {
        throw new ConflictException(
          'The shop’s Kontor shop ID changed meanwhile. Try again.',
        );
      }
      const work = planKontorSend(kontor, await this.local(tx, shopId));
      checkSend(work, fingerprint);
      if (!sendChanges(work)) return { work, wrote: false };

      // The new links in one statement a chunk, so the lock is short.
      for (let start = 0; start < work.link.length; start += LINK_CHUNK) {
        const rows = work.link
          .slice(start, start + LINK_CHUNK)
          .map(
            ({ categoryId, kontorId }) =>
              sql`(${categoryId}::uuid, ${kontorId})`,
          );
        await tx.execute(sql`
          update categories c set kontor_category_id = v.kontor_id
          from (values ${sql.join(rows, sql`, `)}) as v(id, kontor_id)
          where c.id = v.id
        `);
      }
      // Kontor's own failures say whether it may have taken part of it.
      await this.kontor.replaceCategories(shop.kontorShopId, work.tree);
      return { work, wrote: true };
    });

    const { work, wrote } = sent;
    if (!wrote) return { counts: work.counts, mismatches: [] };
    this.logger.log(
      `Sent shop ${shopId}'s ${work.tree.length} categories to Kontor shop ${shop.kontorShopId}`,
    );
    let mismatches: string[];
    try {
      const names = new Map(
        work.tree.map((row, index) => [row.katid, work.categories[index].name]),
      );
      mismatches = sendMismatches(
        work.tree,
        names,
        await this.kontor.categories(shop.kontorShopId),
      );
    } catch (error) {
      mismatches = [
        `Sent, but Kontor’s tree couldn’t be read back: ${error instanceof HttpException ? error.message : 'unknown error'}`,
      ];
    }
    return { counts: work.counts, mismatches };
  }

  private async shop(
    db: Db | Tx,
    shopId: string,
  ): Promise<{ id: string; kontorShopId: string }> {
    const [shop] = await db
      .select({ kontorShopId: shops.kontorShopId })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    if (!shop.kontorShopId) {
      throw new ConflictException(
        'This shop has no Kontor shop ID: add it in the shop’s settings',
      );
    }
    return { id: shopId, kontorShopId: shop.kontorShopId };
  }

  /**
   * Other shops on the same Kontor shop: a send changes their source too.
   * A shop manager sees only their own shops' names, and is blocked when
   * any of the others isn't theirs (a send would change that shop's
   * categories, in Kontor and at its next fetch).
   */
  private async sharing(
    db: Db,
    shop: { id: string; kontorShopId: string },
    user: AdminUser,
  ): Promise<{ warnings: string[]; blockers: string[] }> {
    const others = await db
      .select({ id: shops.id, name: shops.name })
      .from(shops)
      .where(
        and(
          sql`lower(${shops.kontorShopId}) = lower(${shop.kontorShopId})`,
          ne(shops.id, shop.id),
        ),
      )
      .orderBy(asc(shops.name));
    const visible = others.filter((other) => canManageShop(user, other.id));
    const hidden = others.length - visible.length;
    const warnings = visible.map(
      ({ name }) =>
        `${name} uses the same Kontor shop: its categories here aren’t sent, and its next Fetch from Kontor follows this tree.`,
    );
    const blockers =
      hidden > 0
        ? [
            `${hidden === 1 ? 'Another shop' : `${hidden} other shops`} you don’t manage ${hidden === 1 ? 'uses' : 'use'} the same Kontor shop: only an admin can send it to Kontor.`,
          ]
        : [];
    return { warnings, blockers };
  }

  private local(db: Db | Tx, shopId: string): Promise<SendLocalCategory[]> {
    return db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        name: categories.name,
        kontorCategoryId: categories.kontorCategoryId,
      })
      .from(categories)
      .where(eq(categories.shopId, shopId))
      .orderBy(
        sql`${categories.parentId} nulls first`,
        asc(categories.position),
        asc(categories.id),
      );
  }
}
