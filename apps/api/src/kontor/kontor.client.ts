import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Kontor's API (the CRM), without the trailing /search. */
const DEFAULT_URL = 'https://sp3api.kontor-crm.de/api/v1/kontor';
/**
 * Kontor answers in well under a second; don't hold a request longer. A
 * plain AbortSignal, not @nestjs/resilience: one call, and the signal also
 * cancels the request and the body's download.
 */
const TIMEOUT_MS = 15_000;
const TIMED_OUT = `Kontor didn’t answer within ${TIMEOUT_MS / 1000} seconds`;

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

  private async search(body: unknown): Promise<unknown[]> {
    const key = this.config.get<string>('KONTOR_API_KEY')?.trim();
    if (!key) {
      throw new ServiceUnavailableException(
        'Kontor isn’t set up: the API has no KONTOR_API_KEY',
      );
    }
    // Kontor answers an empty 400 for these (e.g. a non-breaking space
    // copied along with the key), which says nothing; say it here.
    if (!/^[\x21-\x7e]+$/.test(key)) {
      throw new ServiceUnavailableException(
        'KONTOR_API_KEY has a character that doesn’t belong in a key (a space, or one that isn’t plain ASCII, e.g. a non-breaking space copied with it). Type it again.',
      );
    }
    const url = this.config.get<string>('KONTOR_API_URL') || DEFAULT_URL;
    let response: Response;
    try {
      response = await fetch(`${url.replace(/\/$/, '')}/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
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
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw new BadGatewayException(
        isTimeout(error) ? TIMED_OUT : 'Couldn’t read Kontor’s answer',
      );
    }
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      answer = undefined;
    }
    if (!isSearchAnswer(answer)) {
      // Kontor's own words help most: its message, or the start of the text.
      const said = describe(answer) ?? excerpt(text);
      throw new BadGatewayException(
        `Kontor answered in an unexpected shape (HTTP ${response.status})${said ? `: ${said}` : ''}`,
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

/** A JSON error's own explanation: message, title, detail or error. */
function describe(answer: unknown): string | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const fields = answer as Record<string, unknown>;
  for (const name of ['message', 'title', 'detail', 'error', 'errorCode']) {
    const value = fields[name];
    if (typeof value === 'string' && value.trim()) return excerpt(value);
  }
  return excerpt(JSON.stringify(answer));
}

/** At most 200 characters of text, without HTML tags or extra spaces. */
function excerpt(text: string): string {
  const plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 200 ? `${plain.slice(0, 200)}…` : plain;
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
