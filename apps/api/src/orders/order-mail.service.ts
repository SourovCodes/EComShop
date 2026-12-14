import { Injectable } from '@nestjs/common';
import { html } from '@nestjs/mail';
import {
  AccountMailService,
  type MailShop,
} from '../accounts/account-mail.service.js';
import type { OrderRow } from '../db/schema.js';

const chf = (rappen: number) => `CHF ${(rappen / 100).toFixed(2)}`;

/** The emails about a paid order, in German: to the customer and the shop. */
@Injectable()
export class OrderMailService {
  constructor(private readonly mail: AccountMailService) {}

  private details(order: OrderRow) {
    const d = order.delivery;
    return [
      html`<table cellpadding="4" style="border-collapse:collapse">
        ${order.lines.map(
          (line) =>
            html`<tr>
              <td>${line.quantity} ×</td>
              <td>${line.name}<br /><small>${line.sku}</small></td>
              <td align="right">${chf(line.total)}</td>
            </tr>`,
        )}
        <tr>
          <td></td>
          <td>Versand</td>
          <td align="right">${chf(order.shipping)}</td>
        </tr>
        <tr>
          <td></td>
          <td>
            <strong>Total</strong>
            ${order.pricesIncludeVat ? 'inkl. MwSt.' : 'exkl. MwSt.'}
          </td>
          <td align="right"><strong>${chf(order.total)}</strong></td>
        </tr>
      </table>`,
      order.reference ? html`<p>Ihre Referenz: ${order.reference}</p>` : html``,
      html`<p>
        <strong>Lieferadresse</strong><br />
        ${d.company || order.organizationName}<br />
        ${d.firstName} ${d.lastName}<br />
        ${d.street}${d.street2 ? html`<br />${d.street2}` : ''}<br />
        ${d.postcode} ${d.city}
      </p>`,
    ];
  }

  /** To whoever ordered, once it is paid. */
  confirmation(shop: MailShop, order: OrderRow): Promise<boolean> {
    const link = this.mail.link(shop, `/account/orders/${order.id}`);
    return this.mail.send(
      shop,
      order.customerEmail,
      `Ihre Bestellung ${order.number} bei ${shop.name}`,
      [
        html`<p>
          Vielen Dank für Ihre Bestellung <strong>${order.number}</strong> für
          ${order.organizationName}. Die Zahlung ist eingegangen; wir machen
          Ihre Lieferung bereit.
        </p>`,
        ...this.details(order),
        link ? html`<p><a href="${link}">Bestellung ansehen</a></p>` : html``,
      ],
    );
  }

  /** To the shop: a paid order to send. */
  newOrder(shop: MailShop, order: OrderRow): Promise<boolean> {
    if (!shop.email) return Promise.resolve(false);
    return this.mail.send(
      shop,
      shop.email,
      `Neue Bestellung ${order.number}: ${order.organizationName}`,
      [
        html`<p>
          ${order.customerName} (${order.customerEmail}) hat für
          <strong>${order.organizationName}</strong> bestellt und bezahlt.
        </p>`,
        ...this.details(order),
      ],
    );
  }
}
