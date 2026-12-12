// Syncing a shop's categories from Kontor (the CRM): what a sync would
// change, as GET /shops/:shopId/kontor/categories shows it.
import { z } from 'zod';

/** A Kontor category, and what a sync would do with it here. */
export type KontorCategoryPreview = {
  kontorId: string;
  /** Kontor's name, decoded ("Spiele & Puzzle"). */
  name: string;
  /** Its parent in Kontor; null at the top. */
  parentKontorId: string | null;
  /** 0 at the top, 1 under a top-level category, … */
  depth: number;
  /**
   * Its slug after a sync: an existing category keeps its own; a new one
   * gets one from its name, numbered (-2, -3, …) if a sibling has it.
   */
  slug: string;
  /** The category here that has this Kontor id; null if it would be new. */
  categoryId: string | null;
  /** The name here, when Kontor's differs (it would be renamed). */
  renamedFrom: string | null;
  /**
   * Whether it would move to another parent here. `movedFrom` names the
   * parent it is under now (null: the top level).
   */
  moved: boolean;
  movedFrom: string | null;
};

/** A category here whose Kontor id Kontor no longer has. */
export type KontorRemovedCategory = {
  categoryId: string;
  name: string;
  kontorId: string;
  /**
   * Whether a sync would delete it: nothing is left in it (no products, no
   * categories made here, nothing else that stays). Otherwise it is kept.
   */
  deletable: boolean;
};

export type KontorCategoryPlan = {
  /** Kontor's categories, parents before their children, in Kontor's order. */
  categories: KontorCategoryPreview[];
  removed: KontorRemovedCategory[];
  counts: {
    new: number;
    renamed: number;
    moved: number;
    /** Removed in Kontor and empty here: would be deleted. */
    deleted: number;
    /** Removed in Kontor but not empty here: would be kept. */
    kept: number;
    unchanged: number;
  };
  /** Things in Kontor's data a sync can't follow, said plainly. */
  warnings: string[];
  /** What stops a sync until it is fixed here; empty when it can run. */
  blockers: string[];
};

/** What POST /shops/:shopId/kontor/categories/sync did. */
export type KontorCategorySyncResult = {
  counts: KontorCategoryPlan['counts'];
  warnings: string[];
};

export type KontorCategoryPreviewAnswer = KontorCategoryPlan & {
  kontorShopId: string;
  /** What the plan would do, hashed: send it back to sync exactly that. */
  fingerprint: string;
};

/** POST …/kontor/categories/sync: the preview's fingerprint. */
export const kontorSyncInputSchema = z.object({
  fingerprint: z.string().min(1).max(200),
});
export type KontorSyncInput = z.infer<typeof kontorSyncInputSchema>;

/** A shop in Kontor: its ID (a shop's `kontorShopId`) and name. */
export type KontorShop = { id: string; name: string };

/**
 * GET /kontor/shops: Kontor's shops by name. The API keeps the list for an
 * hour (`fetchedAt`: when it was read from Kontor); `?refresh=true` reads it
 * again.
 */
export type KontorShopList = { shops: KontorShop[]; fetchedAt: string };

/** A Kontor manufacturer, and what a sync would do with it here. */
export type KontorManufacturerPreview = {
  kontorId: string;
  /** Kontor's name, decoded and trimmed. */
  name: string;
  /** The manufacturer here with this Kontor id; null if it would be new. */
  manufacturerId: string | null;
  /** The name here, when Kontor's differs (it would be renamed). */
  renamedFrom: string | null;
  /** It was kept here after Kontor dropped it, and Kontor has it again. */
  returned: boolean;
};

/** A manufacturer here whose Kontor id Kontor no longer has. */
export type KontorRemovedManufacturer = {
  manufacturerId: string;
  name: string;
  kontorId: string;
  /**
   * Products that have it: deleted by a sync only when none, and when it
   * has no picture.
   */
  productCount: number;
  /** It has a picture set here, so a sync keeps it. */
  hasImage: boolean;
  deletable: boolean;
  /**
   * Already marked not in Kontor here (kept by an earlier sync): keeping
   * it again changes nothing.
   */
  alreadyKept: boolean;
};

/** What a manufacturer sync would change. */
export type KontorManufacturerPlan = {
  /** Kontor's manufacturers, by name. */
  manufacturers: KontorManufacturerPreview[];
  removed: KontorRemovedManufacturer[];
  counts: {
    new: number;
    renamed: number;
    returned: number;
    unchanged: number;
    /** Removed in Kontor, unused and without a picture: a sync deletes them. */
    deleted: number;
    /** Removed in Kontor but used here or with a picture: kept. */
    kept: number;
  };
  /** Problems in Kontor's data, e.g. an id sent twice. */
  warnings: string[];
};

/** GET /kontor/manufacturers: the plan and its fingerprint. */
export type KontorManufacturerPreviewAnswer = KontorManufacturerPlan & {
  /** POST …/sync sends it back, so a sync does exactly what was shown. */
  fingerprint: string;
};

/** POST /kontor/manufacturers/sync: what it did. */
export type KontorManufacturerSyncResult = {
  counts: KontorManufacturerPlan['counts'];
  warnings: string[];
};

/** What a Kontor product sync fetches: everything, or what changed since the last one. */
export const KONTOR_SYNC_KINDS = ['full', 'changes'] as const;
export type KontorSyncKind = (typeof KONTOR_SYNC_KINDS)[number];

export const kontorSyncStartSchema = z.object({
  kind: z.enum(KONTOR_SYNC_KINDS),
});

/** Hours between automatic syncs the admin offers; null is off. */
export const KONTOR_AUTO_SYNC_HOURS = [1, 3, 6, 12, 24] as const;

export const kontorSettingsSchema = z.object({
  autoSyncHours: z
    .number()
    .refine(
      (hours) => (KONTOR_AUTO_SYNC_HOURS as readonly number[]).includes(hours),
      {
        message: `One of ${KONTOR_AUTO_SYNC_HOURS.join(', ')} hours`,
      },
    )
    .nullable(),
});
export type KontorSettings = z.infer<typeof kontorSettingsSchema>;

/** The counts a product sync keeps, each 0 until it happens. */
export type KontorSyncCounts = {
  manufacturers?: number;
  added?: number;
  updated?: number;
  unchanged?: number;
  madeInactive?: number;
  back?: number;
  imagesAdded?: number;
  imagesRemoved?: number;
  imageProblems?: number;
};

/** A Kontor product sync, running or finished. */
export type KontorSyncRun = {
  id: string;
  kind: KontorSyncKind;
  trigger: 'manual' | 'auto';
  status: 'running' | 'done' | 'failed' | 'stopped' | 'interrupted';
  /**
   * reading: Kontor's articles, one shop type after another (done of total
   * is that type's rows); products: saving them here; images: products
   * whose images are synced. (Runs before 2026-12 used `products` for both.)
   */
  phase: 'manufacturers' | 'reading' | 'products' | 'images';
  /** How far the phase is, as done of total (0 of 0 while it's counting). */
  done: number;
  total: number;
  /** What within the phase, e.g. "B2B (2 of 3)". */
  detail: string | null;
  phaseStartedAt: string | null;
  /** When the current step began, e.g. a request Kontor hasn't answered. */
  stepStartedAt: string | null;
  counts: KontorSyncCounts;
  /** The first problems, as messages (at most KONTOR_SYNC_PROBLEMS_MAX). */
  problems: string[];
  /** Why it failed. */
  error: string | null;
  /**
   * The API's clock when it sent this: the admin counts times from the
   * server's clock, not the browser's, which may differ.
   */
  serverTime: string;
  startedAt: string;
  finishedAt: string | null;
};

/** The most problems a run keeps. */
export const KONTOR_SYNC_PROBLEMS_MAX = 200;

/** The settings and when the next automatic sync is due (null when off). */
export type KontorSettingsAnswer = KontorSettings & {
  nextAutoSync: string | null;
};

/** A Kontor image file a sync can never take as it is, and why. */
export type KontorImageSkip = { file: string; reason: string };

/**
 * A Kontor image left out of a product until it's fixed in Kontor (`GET
 * /kontor/products/images-left-out`, by SKU, then Kontor's order).
 */
export type KontorImageLeftOut = KontorImageSkip & {
  productId: string;
  sku: string;
  /** The product's title (the first filled version: B2C, B2B, Edu). */
  name: string;
};

// Sending a shop's categories to Kontor: a full replace of Kontor's tree
// for that shop (overwrite_all), shown first by
// GET /shops/:shopId/kontor/categories/send.

/** A category here, and what sending it would do in Kontor. */
export type KontorSendCategory = {
  categoryId: string;
  /** The id Kontor gets (katid): its Kontor id, or else this category's id. */
  kontorId: string;
  name: string;
  /** 0 at the top, 1 under a top-level category, … */
  depth: number;
  /** New in Kontor, renamed or moved there, or as Kontor has it. */
  change: 'new' | 'renamed' | 'moved' | 'unchanged';
  /** Kontor's name, when sending renames it. */
  renamedFrom: string | null;
  /** Kontor's parent's name when it moves (null: the top level). */
  movedFrom: string | null;
};

/** A category in Kontor that this shop doesn't have: a send deletes it. */
export type KontorSendDeleted = {
  kontorId: string;
  /** Kontor's name, decoded. */
  name: string;
};

export type KontorSendPlan = {
  /** Every category here, parents before their children, in the tree's order. */
  categories: KontorSendCategory[];
  deleted: KontorSendDeleted[];
  counts: {
    new: number;
    renamed: number;
    moved: number;
    deleted: number;
    unchanged: number;
  };
  warnings: string[];
  /** What stops a send; empty when it can run. */
  blockers: string[];
};

export type KontorSendPreviewAnswer = KontorSendPlan & {
  kontorShopId: string;
  /** What the send would do, hashed: send it back to do exactly that. */
  fingerprint: string;
  /** False where the API may not write to Kontor (anywhere but production). */
  canSend: boolean;
};

/** What POST /shops/:shopId/kontor/categories/send did. */
export type KontorSendResult = {
  counts: KontorSendPlan['counts'];
  /**
   * Where Kontor's tree, read back after the send, differs from what was
   * sent; empty when it matches.
   */
  mismatches: string[];
};
