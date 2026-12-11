import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { KontorShop } from '@ecomshop/shared';

/** Kontor's API (the CRM), without the trailing /search. */
const DEFAULT_URL = 'https://sp3api.kontor-crm.de/api/v1/kontor';
/**
 * Kontor answers in well under a second; don't hold a request longer. A
 * plain AbortSignal, not @nestjs/resilience: one call, and the signal also
 * cancels the request and the body's download.
 */
const TIMEOUT_MS = 15_000;
const timedOut = (ms: number) =>
  `Kontor didn’t answer within ${ms / 1000} seconds`;
const UNREACHABLE = 'Couldn’t reach Kontor';

/** Whether a failure was Kontor not answering (timeout or no connection). */
function isUnanswered(error: BadGatewayException): boolean {
  return (
    error.message === UNREACHABLE ||
    error.message.startsWith('Kontor didn’t answer within')
  );
}

/** Shop names: numbers by value, Ä with A (like natural_de here). */
const BY_NAME = new Intl.Collator('de-CH', { numeric: true });

/** Kontor's shop types, as its product search takes them. */
export type KontorShopType = 'B2C' | 'B2B' | 'EDU';

/**
 * One article as Kontor sends it for one shop type: ids trimmed, prices
 * in rappen (0 is taken as not set), image file names in order (the main
 * one first), category ids split.
 */
export type KontorProduct = {
  sku: string;
  title: string;
  shortDescription: string;
  longDescription: string;
  prices: { b2c: number | null; b2b: number | null; edu: number | null };
  stock: number;
  active: boolean;
  ean: string;
  mpn: string;
  manufacturerKontorId: string | null;
  minQuantity: number | null;
  quantityStep: number | null;
  categoryIds: string[];
  images: string[];
  /** Kontor's last change (Updatedatum), as sent. */
  updatedAt: string | null;
};

/** A page of articles, and the rows that couldn't be read (as problems). */
export type KontorProductPage = {
  products: KontorProduct[];
  /** How many rows Kontor sent: the page is the last when it's 0. */
  rows: number;
  /** How many rows match in all (Kontor's `meta.totalCount`), if sent. */
  totalCount: number | null;
  problems: string[];
};

/** Kontor's product search can take long for big pages. */
const PRODUCTS_TIMEOUT_MS = 180_000;

const IMAGE_FIELDS = [
  'MainImageURL',
  ...Array.from({ length: 9 }, (_, index) => `ImageURL_${index + 1}`),
];

/** A manufacturer as Kontor sends it, trimmed and decoded. */
export type KontorManufacturer = { id: string; name: string };

/** A category as Kontor sends it, its name already decoded. */
export type KontorCategory = {
  id: string;
  /** Null for a top-level category. */
  parentId: string | null;
  name: string;
};

/**
 * A category row exactly as Kontor sends it, beside the trimmed and decoded
 * reading. Sending a category back must use these, or Kontor stores a
 * changed id or name (names come HTML-encoded).
 */
export type KontorCategoryAsSent = KontorCategory & {
  sent: { id: string; parentId: string; name: string };
};

/** One category for Kontor's category upsert: `katid`, parent, name. */
export type KontorCategoryWrite = {
  katid: string;
  /** The parent's katid; '' at the top. */
  katidparent: string;
  katname: string;
};

/**
 * A full replace can be much slower than a search: Kontor writes every
 * category (up to 5,000 a shop). Given up after this, Kontor may still
 * finish it.
 */
const CATEGORY_WRITE_TIMEOUT_MS = 180_000;

/** Sent as Kontor's meta.userId: required, not checked. */
const DEFAULT_USER_ID = 'ecomshop';

/** Kontor's answer to a search: `{ success, message, data }`. */
type SearchAnswer = {
  success: boolean;
  message?: unknown;
  data?: unknown;
  meta?: unknown;
};

function isSearchAnswer(value: unknown): value is SearchAnswer {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as SearchAnswer).success === 'boolean'
  );
}

/** A category row: `{ Katid, Katidparent, Katname }`. */
function categoryRow(
  row: unknown,
): { Katid: string; Katidparent: string | null; Katname: string } | null {
  if (typeof row !== 'object' || row === null) return null;
  const { Katid, Katidparent, Katname } = row as Record<string, unknown>;
  if (typeof Katid !== 'string' || !Katid.trim()) return null;
  if (typeof Katname !== 'string') return null;
  if (Katidparent != null && typeof Katidparent !== 'string') return null;
  return { Katid, Katidparent: Katidparent ?? null, Katname };
}

/**
 * Reads from Kontor's search API with the key in KONTOR_API_KEY (and
 * KONTOR_API_URL, if it ever moves). Every failure becomes an HTTP error
 * the admin can show as it is.
 */
@Injectable()
export class KontorClient {
  constructor(private readonly config: ConfigService) {}

  /** Every category of a Kontor shop (an unknown shop has none). */
  async categories(kontorShopId: string): Promise<KontorCategory[]> {
    return (await this.categoriesAsSent(kontorShopId)).map(
      ({ id, parentId, name }) => ({ id, parentId, name }),
    );
  }

  /** The same, each with its row as Kontor sent it (to send it back). */
  async categoriesAsSent(
    kontorShopId: string,
  ): Promise<KontorCategoryAsSent[]> {
    const rows = await this.search({
      entity: 'categories',
      filter: { shopid: kontorShopId },
    });
    return rows.map((row, index) => {
      const parsed = categoryRow(row);
      if (!parsed) {
        throw new BadGatewayException(
          `Kontor sent a category in an unexpected shape (row ${index + 1})`,
        );
      }
      const { Katid, Katidparent, Katname } = parsed;
      return {
        id: Katid.trim(),
        parentId: Katidparent?.trim() || null,
        name: decodeEntities(Katname).trim(),
        sent: { id: Katid, parentId: Katidparent ?? '', name: Katname },
      };
    });
  }

  /**
   * Whether this API may write to Kontor: only in production, and only
   * with KONTOR_WRITES=on, which only the live server sets (FlyWP's
   * Environment page), so a local Docker run with the real key can't.
   */
  canWrite(): boolean {
    return (
      this.config.get<string>('NODE_ENV') === 'production' &&
      this.config.get<string>('KONTOR_WRITES') === 'on'
    );
  }

  /**
   * Replaces a Kontor shop's whole category tree with `tree`
   * (`overwrite_all`): every category not in it is deleted in Kontor.
   * Refused unless `canWrite()` (403), and for an empty tree (it would
   * delete them all), before Kontor is called.
   */
  async replaceCategories(
    kontorShopId: string,
    tree: KontorCategoryWrite[],
  ): Promise<void> {
    if (!this.canWrite()) {
      throw new ForbiddenException(
        'Writing to Kontor is turned off here: only the live API may (NODE_ENV=production and KONTOR_WRITES=on)',
      );
    }
    if (tree.length === 0) {
      throw new BadGatewayException(
        'Refused to send an empty category list: Kontor would delete every category',
      );
    }
    try {
      await this.post(
        'upsert',
        {
          name: 'categories',
          meta: {
            userId:
              this.config.get<string>('KONTOR_USER_ID') || DEFAULT_USER_ID,
          },
          params: {
            shopid: kontorShopId,
            overwrite_all: true,
            categories: tree,
          },
        },
        CATEGORY_WRITE_TIMEOUT_MS,
      );
    } catch (error) {
      // No answer: the request may have reached Kontor and been written.
      // A refusal or an error answer means it wasn't, so it isn't said then.
      if (error instanceof BadGatewayException && isUnanswered(error)) {
        throw new BadGatewayException(
          `${error.message}. Kontor may have taken part of it: look at the preview again.`,
        );
      }
      throw error;
    }
  }

  /**
   * Every manufacturer in Kontor, as sent: ids and names trimmed, names
   * decoded. Duplicates and empty names are left to the plan to report.
   */
  async manufacturers(): Promise<KontorManufacturer[]> {
    const rows = await this.search({ entity: 'manufacturer' });
    return rows.map((row, index) => {
      const { Herstellerid, Hersteller } = (row ?? {}) as Record<
        string,
        unknown
      >;
      if (
        typeof Herstellerid !== 'string' ||
        !Herstellerid.trim() ||
        (Hersteller != null && typeof Hersteller !== 'string')
      ) {
        throw new BadGatewayException(
          `Kontor sent a manufacturer in an unexpected shape (row ${index + 1})`,
        );
      }
      return {
        id: Herstellerid.trim(),
        name: decodeEntities(Hersteller ?? '').trim(),
      };
    });
  }

  /**
   * One page of Kontor's articles with their details for `shopType`, from
   * `skip` on; only those changed since `updateFrom` (Kontor's own
   * Updatedatum, as sent) when given.
   */
  async products(options: {
    shopType: KontorShopType;
    skip: number;
    take: number;
    updateFrom?: string | null;
  }): Promise<KontorProductPage> {
    const { rows, totalCount } = await this.searchWithMeta(
      {
        entity: 'products',
        paging: { skip: options.skip, take: options.take },
        filter: {
          shoptype: options.shopType,
          ...(options.updateFrom ? { updatefrom: options.updateFrom } : {}),
        },
      },
      PRODUCTS_TIMEOUT_MS,
    );
    const products: KontorProduct[] = [];
    const problems: string[] = [];
    rows.forEach((row, index) => {
      const product = productRow(row);
      if (product) products.push(product);
      else {
        problems.push(
          `Kontor sent an article without an article number (${options.shopType}, row ${options.skip + index + 1})`,
        );
      }
    });
    return { products, rows: rows.length, totalCount, problems };
  }

  /** Every shop in Kontor, by name; a repeated ID keeps its first row. */
  async shops(): Promise<KontorShop[]> {
    const rows = await this.search({ entity: 'shops' });
    const shops = rows.map((row, index) => {
      const { Shopid, Name } = (row ?? {}) as Record<string, unknown>;
      if (
        typeof Shopid !== 'string' ||
        !Shopid.trim() ||
        typeof Name !== 'string'
      ) {
        throw new BadGatewayException(
          `Kontor sent a shop in an unexpected shape (row ${index + 1})`,
        );
      }
      return { id: Shopid.trim(), name: decodeEntities(Name).trim() };
    });
    const seen = new Set<string>();
    const unique = shops.filter(({ id }) => {
      const key = id.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return unique.toSorted(
      (a, b) => BY_NAME.compare(a.name, b.name) || a.id.localeCompare(b.id),
    );
  }

  private async search(
    body: unknown,
    timeoutMs = TIMEOUT_MS,
  ): Promise<unknown[]> {
    return (await this.searchWithMeta(body, timeoutMs)).rows;
  }

  /** Kontor's rows, and its total when it sends one. */
  private searchWithMeta(
    body: unknown,
    timeoutMs = TIMEOUT_MS,
  ): Promise<{ rows: unknown[]; totalCount: number | null }> {
    return this.post('search', body, timeoutMs);
  }

  /** Posts to Kontor's `path`; its rows, and its total when it sends one. */
  private async post(
    path: 'search' | 'upsert',
    body: unknown,
    timeoutMs = TIMEOUT_MS,
  ): Promise<{ rows: unknown[]; totalCount: number | null }> {
    const key = this.config.get<string>('KONTOR_API_KEY');
    if (!key) {
      throw new ServiceUnavailableException(
        'Kontor isn’t set up: the API has no KONTOR_API_KEY',
      );
    }
    const url = this.config.get<string>('KONTOR_API_URL') || DEFAULT_URL;
    let response: Response;
    try {
      response = await fetch(`${url.replace(/\/$/, '')}/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': asUtf8Bytes(key),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new BadGatewayException(
        isTimeout(error) ? timedOut(timeoutMs) : UNREACHABLE,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new BadGatewayException('Kontor refused the API key');
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch (error) {
      if (isTimeout(error)) throw new BadGatewayException(timedOut(timeoutMs));
      answer = undefined;
    }
    if (!isSearchAnswer(answer)) {
      throw new BadGatewayException(
        `Kontor answered in an unexpected shape (HTTP ${response.status})`,
      );
    }
    if (!response.ok || !answer.success) {
      const message =
        typeof answer.message === 'string' && answer.message
          ? answer.message
          : `HTTP ${response.status}`;
      throw new BadGatewayException(`Kontor answered: ${message}`);
    }
    const total = (answer.meta as { totalCount?: unknown } | null | undefined)
      ?.totalCount;
    const totalCount =
      typeof total === 'number' && Number.isInteger(total) && total >= 0
        ? total
        : null;
    if (answer.data == null) return { rows: [], totalCount };
    if (!Array.isArray(answer.data)) {
      throw new BadGatewayException('Kontor answered in an unexpected shape');
    }
    return { rows: answer.data, totalCount };
  }
}

/** Reads one article row; null without an article number. */
export function productRow(row: unknown): KontorProduct | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const sku = text(r.Artnr);
  if (!sku) return null;
  const images = IMAGE_FIELDS.map((field) => text(r[field])).filter(Boolean);
  return {
    sku,
    title: decodeEntities(text(r.Shoptitel) || text(r.Bez1)),
    shortDescription: text(r.Kurztext),
    longDescription: text(r.Langtext),
    prices: {
      b2c: rappen(r.price_b2c),
      b2b: rappen(r.price_b2b),
      edu: rappen(r.price_edu),
    },
    stock: wholeNumber(r.Lagerbestand) ?? 0,
    active: r.Ws_aktiv === true,
    ean: text(r.Artean),
    mpn: text(r.Mpn),
    manufacturerKontorId: text(r.Herstellerid) || null,
    minQuantity: quantity(r.Verkaufsmenge),
    quantityStep: quantity(r.Verkaufsmenge_staffel),
    categoryIds: [
      ...new Set(
        text(r.Categories)
          .split(',')
          .map((id) => id.trim()),
      ),
    ].filter(Boolean),
    images: [...new Set(images)],
    updatedAt: text(r.Updatedatum) || null,
  };
}

/** A string trimmed; anything else (null, numbers) as ''. */
function text(value: unknown): string {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : '';
}

/** CHF to rappen; 0, missing or not a number is "not set" (null). */
function rappen(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round(value * 100);
}

function wholeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : null;
}

/** An order quantity of at least 1, else none. */
function quantity(value: unknown): number | null {
  const number = wholeNumber(value);
  return number !== null && number >= 1 && number <= 1_000_000 ? number : null;
}

/**
 * The key as its UTF-8 bytes, one character per byte. Kontor's keys may
 * have characters that aren't ASCII ("ß"). fetch sends a character up to
 * U+00FF as one byte (Latin-1), which Kontor answers with an empty 400,
 * and throws on any character above it (e.g. "€"); curl sends UTF-8.
 * This makes fetch send the UTF-8 bytes too, for both.
 */
export function asUtf8Bytes(text: string): string {
  return Buffer.from(text, 'utf8').toString('latin1');
}

/** What fetch throws when AbortSignal.timeout fires. */
function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * Turns HTML entities back into text: Kontor sends "Spiele &amp; Puzzle".
 * Unknown named entities stay as they are.
 */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[\da-f]+|#\d+|[a-z]+);/gi,
    (entity: string, code: string) => {
      if (code[0] === '#') {
        const value =
          code[1].toLowerCase() === 'x'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return value > 0 && value <= 0x10ffff
          ? String.fromCodePoint(value)
          : entity;
      }
      return NAMED[code.toLowerCase()] ?? entity;
    },
  );
}
