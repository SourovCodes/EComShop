import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Sealed text: a version, then the IV, the tag and the ciphertext. */
const VERSION = 'v1';

/**
 * Encrypts secrets kept in the database (the WordPress shops' WooCommerce
 * keys) with AES-256-GCM and the 32-byte key in SECRETS_KEY (base64, e.g.
 * `openssl rand -base64 32`). Each value is bound to where it's stored
 * (`context`, e.g. "shop_wordpress:<shopId>:consumer_key"), so a sealed
 * value copied to another row or column doesn't open.
 */
@Injectable()
export class SecretBox {
  constructor(private readonly config: ConfigService) {}

  /** Whether SECRETS_KEY is set to a usable key. */
  isReady(): boolean {
    return this.readKey() !== null;
  }

  seal(text: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(context));
    const sealed = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [VERSION, iv, cipher.getAuthTag(), sealed]
      .map((part) =>
        typeof part === 'string' ? part : part.toString('base64url'),
      )
      .join('.');
  }

  /** 409 when it doesn't open (another key, or another row's value). */
  open(sealed: string, context: string): string {
    const key = this.key();
    const [version, iv, tag, data] = sealed.split('.');
    try {
      if (version !== VERSION || !iv || !tag || data === undefined) {
        throw new Error('not sealed here');
      }
      const decipher = createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(iv, 'base64url'),
      );
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(data, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new ConflictException(
        'The saved keys can’t be read (SECRETS_KEY was changed?): enter them again',
      );
    }
  }

  private key(): Buffer {
    const key = this.readKey();
    if (!key) {
      throw new ServiceUnavailableException(
        'SECRETS_KEY isn’t set on the API (32 bytes, base64: openssl rand -base64 32), so keys can’t be stored',
      );
    }
    return key;
  }

  private readKey(): Buffer | null {
    const text = this.config.get<string>('SECRETS_KEY')?.trim();
    if (!text) return null;
    const key = Buffer.from(text, 'base64');
    return key.length === 32 ? key : null;
  }
}
