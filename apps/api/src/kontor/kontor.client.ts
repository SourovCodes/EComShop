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

  /**
   * The key: KONTOR_API_KEY_BASE64 decoded (UTF-8) when set, so keys with
   * special characters survive .env files and settings pages, else
   * KONTOR_API_KEY. Refused, with what to fix, when it can't be sent.
   */
  private apiKey(): string {
    const encoded = this.config.get<string>('KONTOR_API_KEY_BASE64')?.trim();
    const name = encoded ? 'KONTOR_API_KEY_BASE64' : 'KONTOR_API_KEY';
    let key: string | undefined;
    if (encoded) {
      if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(encoded)) {
        throw new ServiceUnavailableException(
          "KONTOR_API_KEY_BASE64 isn’t base64: encode the key again (printf %s '…' | base64).",
        );
      }
      try {
        key = new TextDecoder('utf-8', { fatal: true })
          .decode(Buffer.from(encoded, 'base64'))
          .trim();
      } catch {
        throw new ServiceUnavailableException(
          'KONTOR_API_KEY_BASE64 doesn’t decode to UTF-8 text: encode the key again from UTF-8.',
        );
      }
    } else {
      key = this.config.get<string>('KONTOR_API_KEY')?.trim();
    }
    if (!key) {
      throw new ServiceUnavailableException(
        'Kontor isn’t set up: the API has no KONTOR_API_KEY (or KONTOR_API_KEY_BASE64)',
      );
    }
    // What a file not saved as UTF-8 turns a special character into.
    if (key.includes('\uFFFD')) {
      throw new ServiceUnavailableException(
        `${name} has a character that didn’t read as UTF-8: save the .env file (or the setting) as UTF-8 and enter the key again, or use KONTOR_API_KEY_BASE64.`,
      );
    }
    // Spaces and control characters inside can't be sent in a header.
    if (hasSpaceOrControl(key)) {
      throw new ServiceUnavailableException(
        `${name} has a space or a control character in it. Enter the key again.`,
      );
    }
    return key;
  }

  private async search(body: unknown): Promise<unknown[]> {
    const key = this.apiKey();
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

/**
 * The key as its UTF-8 bytes, one character per byte. Kontor's keys may
 * have characters that aren't ASCII; fetch sends each character as one
 * byte (Latin-1), which Kontor answers with an empty 400, while curl and
 * other clients send UTF-8. This makes fetch send the UTF-8 bytes.
 */
export function asUtf8Bytes(text: string): string {
  return Buffer.from(text, 'utf8').toString('latin1');
}

/** Whether the text has a space or a control character in it. */
function hasSpaceOrControl(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f || /\s/.test(text[index])) return true;
  }
  return false;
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
