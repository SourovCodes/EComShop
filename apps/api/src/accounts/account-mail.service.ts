import { Injectable, Logger } from '@nestjs/common';
import { html, Mailer, type SafeHtml } from '@nestjs/mail';
import { INVITATION_DAYS, PASSWORD_RESET_HOURS } from '@ecomshop/shared';
import type { ShopRow } from '../db/schema.js';
import { storefrontUrl } from './mail.config.js';

type MailShop = Pick<ShopRow, 'name' | 'domain' | 'email'>;

/**
 * The emails about accounts, in German like the storefronts. Sending never
 * fails a request: a mail that can't be sent is logged, and `false` tells
 * the caller.
 */
@Injectable()
export class AccountMailService {
  private readonly logger = new Logger(AccountMailService.name);

  constructor(private readonly mailer: Mailer) {}

  /** To the shop: an organization signed up and waits for approval. */
  newOrganization(
    shop: MailShop,
    organization: {
      name: string;
      city: string;
      contact: string;
      email: string;
    },
  ): Promise<boolean> {
    if (!shop.email) return Promise.resolve(false);
    return this.send(
      shop,
      shop.email,
      `Neue Organisation: ${organization.name}`,
      [
        html`<p>
          <strong>${organization.name}</strong> (${organization.city}) hat sich
          bei ${shop.name} registriert und wartet auf die Freigabe.
        </p>`,
        html`<p>Kontakt: ${organization.contact}, ${organization.email}</p>`,
        html`<p>Die Freigabe erfolgt im Admin unter «Organisationen».</p>`,
      ],
    );
  }

  /** To the new organization's admin: we got it, approval follows. */
  registrationReceived(
    shop: MailShop,
    to: string,
    data: { firstName: string; organizationName: string },
  ): Promise<boolean> {
    return this.send(shop, to, `Ihre Registrierung bei ${shop.name}`, [
      html`<p>Guten Tag ${data.firstName}</p>`,
      html`<p>
        Vielen Dank für die Registrierung von
        <strong>${data.organizationName}</strong> bei ${shop.name}. Wir prüfen
        Ihre Angaben und melden uns, sobald Ihr Konto freigeschaltet ist.
      </p>`,
    ]);
  }

  /** To an organization's admins: approved, or not. */
  organizationDecided(
    shop: MailShop,
    to: string[],
    data: { organizationName: string; approved: boolean },
  ): Promise<boolean> {
    if (to.length === 0) return Promise.resolve(false);
    const link = this.link(shop, '/account');
    return this.send(
      shop,
      to,
      data.approved
        ? `Ihr Konto bei ${shop.name} ist freigeschaltet`
        : `Ihre Registrierung bei ${shop.name}`,
      data.approved
        ? [
            html`<p>
              <strong>${data.organizationName}</strong> ist freigeschaltet. Sie
              können jetzt bei ${shop.name} bestellen.
            </p>`,
            link ? html`<p><a href="${link}">Zum Konto</a></p>` : html``,
          ]
        : [
            html`<p>
              Leider können wir die Registrierung von
              <strong>${data.organizationName}</strong> bei ${shop.name} nicht
              freischalten. Bei Fragen antworten Sie bitte auf diese E-Mail.
            </p>`,
          ],
    );
  }

  /** To someone invited to join an organization. */
  invitation(
    shop: MailShop,
    to: string,
    data: { organizationName: string; invitedBy: string; token: string },
  ): Promise<boolean> {
    const link = this.link(shop, '/account/invitation', data.token);
    if (!link) return this.noLink(shop);
    return this.send(shop, to, `Einladung zu ${data.organizationName}`, [
      html`<p>
        ${data.invitedBy} lädt Sie ein, für
        <strong>${data.organizationName}</strong> bei ${shop.name} zu bestellen.
      </p>`,
      html`<p><a href="${link}">Einladung annehmen</a></p>`,
      html`<p>Der Link ist ${INVITATION_DAYS} Tage gültig.</p>`,
    ]);
  }

  /** To a customer who asked to set a new password. */
  passwordReset(
    shop: MailShop,
    to: string,
    data: { firstName: string; token: string },
  ): Promise<boolean> {
    const link = this.link(shop, '/account/reset', data.token);
    if (!link) return this.noLink(shop);
    return this.send(shop, to, `Neues Passwort für ${shop.name}`, [
      html`<p>Guten Tag ${data.firstName}</p>`,
      html`<p>
        Über diesen Link setzen Sie ein neues Passwort:
        <a href="${link}">Passwort neu setzen</a>
      </p>`,
      html`<p>
        Der Link ist ${PASSWORD_RESET_HOURS} Stunden gültig. Wenn Sie das nicht
        angefordert haben, können Sie diese E-Mail ignorieren.
      </p>`,
    ]);
  }

  /**
   * A page of the shop's storefront (German, its only language so far).
   * The token goes after `#`, which browsers don't send to servers or put
   * in the Referer, so it stays out of logs.
   */
  private link(shop: MailShop, path: string, token?: string): string | null {
    const base = storefrontUrl(shop);
    if (!base) return null;
    return `${base}/de${path}${token ? `#${token}` : ''}`;
  }

  private noLink(shop: MailShop): Promise<boolean> {
    this.logger.error(
      `No email sent: the shop "${shop.name}" has no domain to link to`,
    );
    return Promise.resolve(false);
  }

  private async send(
    shop: MailShop,
    to: string | string[],
    subject: string,
    parts: SafeHtml[],
  ): Promise<boolean> {
    try {
      await this.mailer.send({
        to,
        subject,
        html: html`${parts}
          <p>Freundliche Grüsse<br />${shop.name}</p>`,
        ...(shop.email ? { replyTo: shop.email } : {}),
      });
      return true;
    } catch (error) {
      // Not the address: logs outlive accounts.
      this.logger.error(
        `Email "${subject}" was not sent: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
