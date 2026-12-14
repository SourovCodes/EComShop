import { Logger } from '@nestjs/common';
import {
  SmtpTransport,
  type MailMessage,
  type MailModuleOptions,
  MailTransport,
  type MailTransportResult,
} from '@nestjs/mail';

/** Mailpit, as it listens on a developer's computer. */
const LOCAL_SMTP = 'smtp://127.0.0.1:1025';

/** Stands in when no mail server is set up: every send fails, said once. */
class NoMailTransport extends MailTransport {
  send(_message: MailMessage): Promise<MailTransportResult> {
    const error = new Error('Email is not set up (SMTP_URL)');
    // Trying again can't help.
    Object.assign(error, { permanent: true });
    return Promise.reject(error);
  }
}

/**
 * Where emails go: the SMTP server in `SMTP_URL`
 * (`smtp://user:password@host:587`). Without it, Mailpit on this computer
 * in development, and nothing in production (sends fail and are logged;
 * the API still starts). `MAIL_FROM` is the sender.
 */
export function mailOptions(): MailModuleOptions {
  const url = process.env.SMTP_URL?.trim();
  const production = process.env.NODE_ENV === 'production';
  if (!url && production) {
    new Logger('Mail').warn(
      'SMTP_URL is not set: no emails are sent (registrations, invitations)',
    );
  }
  return {
    transport:
      url || !production
        ? new SmtpTransport({ url: url || LOCAL_SMTP })
        : new NoMailTransport(),
    from: process.env.MAIL_FROM?.trim() || 'EComShop <no-reply@localhost>',
    // One more try, then the request goes on without the email.
    retry: 2,
  };
}

/**
 * Where a shop's storefront is, for links in emails: its domain. Outside
 * production the storefront running on this computer instead
 * (`STOREFRONT_URL`, default http://localhost:3000). Null: nowhere to link.
 */
export function storefrontUrl(shop: { domain: string | null }): string | null {
  if (process.env.NODE_ENV !== 'production') {
    return (
      process.env.STOREFRONT_URL?.trim() || 'http://localhost:3000'
    ).replace(/\/+$/, '');
  }
  return shop.domain ? `https://${shop.domain}` : null;
}
