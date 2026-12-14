import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  ORDER_STATUS_STEPS,
  PRICES_INCLUDE_VAT,
  type Order,
  type OrderCheckout,
  type OrderInputData,
  type OrderLine,
  type OrderListItem,
  type OrderListQueryData,
  type OrderPage,
  type OrderStatus,
} from '@ecomshop/shared';
import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { toAccount, type AccountContext } from '../accounts/account-context.js';
import { storefrontUrl } from '../accounts/mail.config.js';
import { OrganizationsService } from '../accounts/organizations.service.js';
import { orders, shops, type OrderRow, type ShopRow } from '../db/schema.js';
import { StorefrontService } from '../storefront/storefront.service.js';
import { OrderMailService } from './order-mail.service.js';
import { PaymentGateway } from './payment.gateway.js';

/** Stripe takes no payment under 50 rappen. */
const MIN_TOTAL = 50;

function toListItem(row: OrderRow): OrderListItem {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    organizationName: row.organizationName,
    customerName: row.customerName,
    total: row.total,
    createdAt: row.createdAt.toISOString(),
  };
}

function toOrder(row: OrderRow): Order {
  return {
    ...toListItem(row),
    shopId: row.shopId,
    organizationId: row.organizationId,
    customerEmail: row.customerEmail,
    reference: row.reference,
    lines: row.lines,
    subtotal: row.subtotal,
    shipping: row.shipping,
    pricesIncludeVat: row.pricesIncludeVat,
    billing: row.billing,
    delivery: row.delivery,
    paidAt: row.paidAt?.toISOString() ?? null,
    shippedAt: row.shippedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  };
}

const likeText = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * Orders: placed from a storefront by a member who may order, paid on
 * Stripe's page, then shown to the customer, their organization and the
 * shop's admin.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly storefront: StorefrontService,
    private readonly organizations: OrganizationsService,
    private readonly payments: PaymentGateway,
    private readonly mail: OrderMailService,
  ) {}

  private async shop(shopId: string): Promise<ShopRow> {
    const [shop] = await this.db
      .select()
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  /**
   * Places an order for the cart as the customer saw it and answers where
   * to pay. 403 for someone who may not order; 409 only when the cart would be
   * something else by now (a price, the shipping, what is in stock: the
   * storefront shows the cart again); 503 while the shop takes no payments.
   */
  async place(
    context: AccountContext,
    input: OrderInputData,
  ): Promise<OrderCheckout> {
    if (!toAccount(context).canOrder) {
      throw new ForbiddenException('This account can’t order');
    }
    const shop = await this.shop(context.organization.shopId);
    if (
      !shop.paymentMethods.includes('stripe') ||
      !PRICES_INCLUDE_VAT[shop.type]
    ) {
      // Shops whose prices exclude VAT need it added: not built yet.
      throw new ServiceUnavailableException(
        'This shop doesn’t take orders online',
      );
    }
    if (!this.payments.configured(shop)) {
      throw new ServiceUnavailableException('Paying online isn’t set up yet');
    }
    const location = (await this.organizations.locations(context)).find(
      (each) => each.id === input.locationId,
    );
    if (!location) throw new BadRequestException('Unknown delivery address');

    const cart = await this.storefront.cart(shop.id, { items: input.items });
    const asked = new Map<string, number>();
    for (const item of input.items) {
      const key = item.sku.toLowerCase();
      asked.set(key, (asked.get(key) ?? 0) + item.quantity);
    }
    const unchanged =
      cart.orderable &&
      cart.removed.length === 0 &&
      cart.total === input.total &&
      cart.lines.every(
        (line) => asked.get(line.product.sku.toLowerCase()) === line.quantity,
      );
    if (!unchanged) {
      throw new ConflictException(
        'Your cart has changed. Please check it and order again.',
      );
    }
    if (cart.total < MIN_TOTAL) {
      throw new ServiceUnavailableException(
        'This order is too small to pay online',
      );
    }

    const lines: OrderLine[] = cart.lines.map((line) => ({
      sku: line.product.sku,
      name: line.product.name,
      quantity: line.quantity,
      unitPrice: line.product.price ?? 0,
      total: line.total ?? 0,
    }));
    const { id: _id, isDefault: _default, ...delivery } = location;
    const [created] = await this.db
      .insert(orders)
      .values({
        shopId: shop.id,
        organizationId: context.organization.id,
        customerId: context.customer.id,
        organizationName: context.organization.name,
        customerName: `${context.customer.firstName} ${context.customer.lastName}`,
        customerEmail: context.customer.email,
        reference: input.reference,
        lines,
        subtotal: cart.subtotal,
        shipping: cart.shipping,
        total: cart.total,
        pricesIncludeVat: PRICES_INCLUDE_VAT[shop.type],
        billing: context.organization.billing,
        delivery,
      })
      .returning();

    const base = storefrontUrl(shop);
    try {
      if (!base) throw new Error('The shop has no domain to come back to');
      const session = await this.payments.createSession(shop, {
        orderId: created.id,
        orderNumber: created.number,
        customerEmail: created.customerEmail,
        lines: [
          ...lines,
          ...(cart.shipping > 0
            ? [{ name: 'Versand', unitPrice: cart.shipping, quantity: 1 }]
            : []),
        ],
        successUrl: `${base}/de/account/orders/${created.id}?paid=1`,
        cancelUrl: `${base}/de/cart`,
      });
      const [order] = await this.db
        .update(orders)
        .set({ stripeSessionId: session.id })
        .where(eq(orders.id, created.id))
        .returning();
      return { order: toOrder(order), paymentUrl: session.url };
    } catch (error) {
      // No payment page: the order can never be paid.
      await this.db
        .update(orders)
        .set({ status: 'cancelled', cancelledAt: new Date() })
        .where(eq(orders.id, created.id));
      this.logger.error(
        `No payment page for order ${created.number}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(
        'The payment couldn’t be started. Please try again.',
      );
    }
  }

  /**
   * Brings a waiting order up to date with its payment page: paid (the
   * customer and the shop get their emails, once) or, when the page was
   * left to time out, cancelled. Both the webhook and the customer's
   * return to the shop call this, whichever comes first.
   */
  private async settle(row: OrderRow, shop?: ShopRow): Promise<OrderRow> {
    if (row.status !== 'pending' || !row.stripeSessionId) return row;
    shop ??= await this.shop(row.shopId);
    if (!this.payments.configured(shop)) return row;
    const state = await this.payments.state(shop, row.stripeSessionId);
    if (state.status === 'open') return row;
    const paid = state.status === 'paid';
    // Only from pending, so two callers can't both send the emails.
    const [changed] = await this.db
      .update(orders)
      .set(
        paid
          ? {
              status: 'paid',
              paidAt: new Date(),
              stripePaymentId: state.paymentId,
            }
          : { status: 'cancelled', cancelledAt: new Date() },
      )
      .where(and(eq(orders.id, row.id), eq(orders.status, 'pending')))
      .returning();
    if (!changed) {
      const [now] = await this.db
        .select()
        .from(orders)
        .where(eq(orders.id, row.id));
      return now;
    }
    if (paid) {
      await this.mail.confirmation(shop, changed);
      await this.mail.newOrder(shop, changed);
    }
    return changed;
  }

  /** As `settle`, but a failure to ask Stripe only leaves the order waiting. */
  private async settled(row: OrderRow): Promise<OrderRow> {
    try {
      return await this.settle(row);
    } catch (error) {
      this.logger.warn(
        `Order ${row.number}: payment not checked (${error instanceof Error ? error.message : String(error)})`,
      );
      return row;
    }
  }

  /** A verified call from Stripe about a payment page (unknown ones: nothing). */
  async paymentEvent(
    shopId: string,
    rawBody: Buffer,
    signature: string,
  ): Promise<void> {
    const shop = await this.shop(shopId);
    const event = this.payments.event(shop, rawBody, signature);
    if (event === 'invalid') {
      throw new BadRequestException('Not a valid Stripe signature');
    }
    if (!event) return;
    const [row] = await this.db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.shopId, shopId),
          eq(orders.stripeSessionId, event.sessionId),
        ),
      );
    // A failure here answers 500, and Stripe calls again later.
    if (row) await this.settle(row, shop);
  }

  // The customer's side.

  /** Whose orders this member sees: their own, or the whole organization's. */
  private visible(context: AccountContext): SQL | undefined {
    return and(
      eq(orders.organizationId, context.organization.id),
      context.permissions.includes('viewOrganizationOrders')
        ? undefined
        : eq(orders.customerId, context.customer.id),
    );
  }

  /** Newest first; never the ones whose payment was given up. */
  async listFor(context: AccountContext): Promise<OrderListItem[]> {
    const rows = await this.db
      .select()
      .from(orders)
      .where(
        and(
          this.visible(context),
          sql`(${orders.status} <> 'cancelled' or ${orders.paidAt} is not null)`,
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(200);
    return rows.map(toListItem);
  }

  async getFor(context: AccountContext, id: string): Promise<Order> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, id), this.visible(context)));
    if (!row) throw new NotFoundException('Order not found');
    return toOrder(await this.settled(row));
  }

  // The shop's side (the admin).

  async list(shopId: string, query: OrderListQueryData): Promise<OrderPage> {
    const number = /^\d{1,9}$/.test(query.q ?? '') ? Number(query.q) : null;
    const where = and(
      eq(orders.shopId, shopId),
      query.status === 'all' ? undefined : eq(orders.status, query.status),
      query.q
        ? or(
            number === null ? undefined : eq(orders.number, number),
            ilike(orders.organizationName, likeText(query.q)),
            ilike(orders.customerName, likeText(query.q)),
            ilike(orders.customerEmail, likeText(query.q)),
          )
        : undefined,
    );
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(orders)
        .where(where)
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .offset(query.offset)
        .limit(query.limit),
      this.db.select({ total: count() }).from(orders).where(where),
    ]);
    const end = query.offset + rows.length;
    return {
      items: rows.map(toListItem),
      total,
      nextOffset: end < total ? end : null,
    };
  }

  private async row(shopId: string, id: string): Promise<OrderRow> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, id), eq(orders.shopId, shopId)));
    if (!row) throw new NotFoundException('Order not found');
    return row;
  }

  async get(shopId: string, id: string): Promise<Order> {
    return toOrder(await this.settled(await this.row(shopId, id)));
  }

  /**
   * Marks a paid order shipped, or cancels one (waiting or paid). 409 for
   * a step its status doesn't allow. Cancelling a paid order refunds
   * nothing: that is done in Stripe.
   */
  async setStatus(
    shopId: string,
    id: string,
    status: Extract<OrderStatus, 'shipped' | 'cancelled'>,
  ): Promise<Order> {
    const shop = await this.shop(shopId);
    // A payment that just came in counts first.
    const current = await this.settled(await this.row(shopId, id));
    if (!ORDER_STATUS_STEPS[current.status].includes(status)) {
      throw new ConflictException(
        `An order that is ${current.status} can’t become ${status}`,
      );
    }
    const [changed] = await this.db
      .update(orders)
      .set(
        status === 'shipped'
          ? { status, shippedAt: new Date() }
          : { status, cancelledAt: new Date() },
      )
      .where(and(eq(orders.id, id), eq(orders.status, current.status)))
      .returning();
    if (!changed) throw new ConflictException('The order changed meanwhile');
    if (current.status === 'pending' && current.stripeSessionId) {
      // So it can't be paid after all.
      await this.payments
        .expire(shop, current.stripeSessionId)
        .catch((error: unknown) =>
          this.logger.warn(
            `Order ${current.number}: page not closed (${String(error)})`,
          ),
        );
    }
    return toOrder(changed);
  }
}
