import {
  BadGatewayException,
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
const TIMED_OUT = `Kontor didn’t answer within ${TIMEOUT_MS / 1000} seconds`;

/** Shop names: numbers by value, Ä with A (like natural_de here). */
const BY_NAME = new Intl.Collator('de-CH', { numeric: true });

/** A manufacturer as Kontor sends it, trimmed and decoded. */
export type KontorManufacturer = { id: string; name: string };

/** A category as Kontor sends it, its name already decoded. */
export type KontorCategory = {
  id: string;
  /** Null for a top-level category. */
  parentId: string | null;
  name: string;
};

/** Kontor's answer to a search: `{ success, message, data }`. */
type SearchAnswer = { success: boolean; message?: unknown; data?: unknown };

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
      };
    });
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

  private async search(body: unknown): Promise<unknown[]> {
    const key = this.config.get<string>('KONTOR_API_KEY');
    if (!key) {
      throw new ServiceUnavailableException(
        'Kontor isn’t set up: the API has no KONTOR_API_KEY',
      );
    }
    const url = this.config.get<string>('KONTOR_API_URL') || DEFAULT_URL;
    let response: Response;
    try {
      response = await fetch(`${url.replace(/\/$/, '')}/search`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': asUtf8Bytes(key),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new BadGatewayException(
        isTimeout(error) ? TIMED_OUT : 'Couldn’t reach Kontor',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new BadGatewayException('Kontor refused the API key');
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch (error) {
      if (isTimeout(error)) throw new BadGatewayException(TIMED_OUT);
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
    if (answer.data == null) return [];
    if (!Array.isArray(answer.data)) {
      throw new BadGatewayException('Kontor answered in an unexpected shape');
    }
    return answer.data;
  }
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
