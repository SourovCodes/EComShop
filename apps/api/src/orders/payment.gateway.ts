import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';

/** The shop a payment is for: its short name picks its Stripe account. */
export type PaymentShop = { key: string | null };

export type PaymentSessionInput = {
  orderId: string;
  orderNumber: number;
  customerEmail: string;
  lines: { name: string; unitPrice: number; quantity: number }[];
  /** Where Stripe sends the customer after paying, and after giving up. */
  successUrl: string;
  cancelUrl: string;
};

/** paid; open: not paid yet, still payable; expired: can't be paid any more. */
export type PaymentState = {
  status: 'paid' | 'open' | 'expired';
  paymentId: string | null;
};

/** What Stripe tells us about a payment page, from a verified webhook. */
export type PaymentEvent = { sessionId: string; orderId: string | null };

/**
 * Taking payments. The app talks to this, and tests replace it; the real
 * one is `StripeGateway`.
 */
export abstract class PaymentGateway {
  /** Whether the shop's Stripe account is set up here. */
  abstract configured(shop: PaymentShop): boolean;
  /** A payment page for an order: its id and address. */
  abstract createSession(
    shop: PaymentShop,
    input: PaymentSessionInput,
  ): Promise<{ id: string; url: string }>;
  abstract state(shop: PaymentShop, sessionId: string): Promise<PaymentState>;
  /** Closes a payment page nobody paid on (nothing if it is closed). */
  abstract expire(shop: PaymentShop, sessionId: string): Promise<void>;
  /**
   * Checks a webhook call's signature against the shop's secret; null
   * when it isn't Stripe's (or no secret is set), or isn't about a
   * payment page.
   */
  abstract event(
    shop: PaymentShop,
    rawBody: Buffer,
    signature: string,
  ): PaymentEvent | null | 'invalid';
}

/** `STRIPE_SECRET_KEY_3AG_EDUCATION` for the shop `3ag-education`. */
export function stripeEnvName(prefix: string, key: string): string {
  return `${prefix}_${key.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
}

/** How long a payment page stays open (Stripe's minimum is 30 minutes). */
const SESSION_MINUTES = 31;

/**
 * Stripe Checkout: Stripe's own payment page, so card details never reach
 * us. Each shop has its own Stripe account: its secret key and webhook
 * secret come from the environment, named after the shop's short name
 * (`STRIPE_SECRET_KEY_<KEY>`, `STRIPE_WEBHOOK_SECRET_<KEY>`).
 */
@Injectable()
export class StripeGateway extends PaymentGateway {
  private readonly clients = new Map<string, Stripe>();

  private secret(prefix: string, shop: PaymentShop): string | undefined {
    if (!shop.key) return undefined;
    return process.env[stripeEnvName(prefix, shop.key)]?.trim() || undefined;
  }

  private client(shop: PaymentShop): Stripe {
    const key = this.secret('STRIPE_SECRET_KEY', shop);
    if (!key) throw new Error('Stripe is not set up for this shop');
    let client = this.clients.get(key);
    if (!client) {
      client = new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000 });
      this.clients.set(key, client);
    }
    return client;
  }

  configured(shop: PaymentShop): boolean {
    return this.secret('STRIPE_SECRET_KEY', shop) !== undefined;
  }

  async createSession(shop: PaymentShop, input: PaymentSessionInput) {
    const session = await this.client(shop).checkout.sessions.create(
      {
        mode: 'payment',
        locale: 'de',
        customer_email: input.customerEmail,
        client_reference_id: input.orderId,
        metadata: { orderId: input.orderId },
        payment_intent_data: {
          description: `Bestellung ${input.orderNumber}`,
          metadata: { orderId: input.orderId },
        },
        line_items: input.lines.map((line) => ({
          quantity: line.quantity,
          price_data: {
            currency: 'chf',
            unit_amount: line.unitPrice,
            product_data: { name: line.name.slice(0, 250) },
          },
        })),
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
      },
      // Asking twice for one order makes one payment page.
      { idempotencyKey: `order-${input.orderId}` },
    );
    if (!session.url) throw new Error('Stripe gave no payment page');
    return { id: session.id, url: session.url };
  }

  async state(shop: PaymentShop, sessionId: string): Promise<PaymentState> {
    const session =
      await this.client(shop).checkout.sessions.retrieve(sessionId);
    const payment = session.payment_intent;
    return {
      status:
        session.payment_status === 'paid'
          ? 'paid'
          : session.status === 'expired'
            ? 'expired'
            : 'open',
      paymentId: typeof payment === 'string' ? payment : (payment?.id ?? null),
    };
  }

  async expire(shop: PaymentShop, sessionId: string): Promise<void> {
    try {
      await this.client(shop).checkout.sessions.expire(sessionId);
    } catch (error) {
      // Already paid or closed: nothing to close.
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
        throw error;
      }
    }
  }

  event(shop: PaymentShop, rawBody: Buffer, signature: string) {
    const secret = this.secret('STRIPE_WEBHOOK_SECRET', shop);
    const key = this.secret('STRIPE_SECRET_KEY', shop);
    if (!secret || !key) return 'invalid';
    let event: Stripe.Event;
    try {
      event = this.client(shop).webhooks.constructEvent(
        rawBody,
        signature,
        secret,
      );
    } catch {
      return 'invalid';
    }
    if (
      event.type !== 'checkout.session.completed' &&
      event.type !== 'checkout.session.async_payment_succeeded' &&
      event.type !== 'checkout.session.expired'
    ) {
      return null;
    }
    const session = event.data.object;
    return {
      sessionId: session.id,
      orderId: session.metadata?.orderId ?? session.client_reference_id,
    };
  }
}
