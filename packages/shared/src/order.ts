import { z } from 'zod';
import type { Address, BillingAddress } from './organization.js';
import { cartInputSchema } from './storefront.js';

// Orders: what a member of an organization bought in a shop, kept as it
// was at that moment (names, prices, addresses), whatever changes later.

/**
 * pending: placed, waiting for the payment. paid: to be sent. shipped:
 * sent. cancelled: never paid (the payment page was left or timed out), or
 * called off by the shop.
 */
export const ORDER_STATUSES = [
  'pending',
  'paid',
  'shipped',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** What the shop may set by hand, from which status. */
export const ORDER_STATUS_STEPS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['cancelled'],
  paid: ['shipped', 'cancelled'],
  shipped: [],
  cancelled: [],
};

export const ORDER_REFERENCE_MAX = 100;

/** The storefront's checkout: the cart as shown, where to, and its total. */
export const orderInputSchema = cartInputSchema.extend({
  /** One of the organization's delivery addresses the member may use. */
  locationId: z.uuid(),
  /** The customer's own reference for the order; empty for none. */
  reference: z.string().trim().max(ORDER_REFERENCE_MAX),
  /**
   * The total the customer saw, in rappen: the order is refused when it
   * would cost something else by now (a price or the shipping changed).
   */
  total: z.number().int().min(0),
});
export type OrderInput = z.input<typeof orderInputSchema>;
export type OrderInputData = z.output<typeof orderInputSchema>;

export type OrderLine = {
  sku: string;
  name: string;
  quantity: number;
  /** One piece, in rappen. */
  unitPrice: number;
  total: number;
};

export type OrderListItem = {
  id: string;
  /** What customers and the shop call it, e.g. 100042. */
  number: number;
  status: OrderStatus;
  organizationName: string;
  /** Who ordered. */
  customerName: string;
  total: number;
  createdAt: string;
};

export type Order = OrderListItem & {
  shopId: string;
  organizationId: string | null;
  customerEmail: string;
  reference: string;
  lines: OrderLine[];
  subtotal: number;
  shipping: number;
  /** Whether these amounts include VAT (the shop's type decides). */
  pricesIncludeVat: boolean;
  billing: BillingAddress;
  /** The delivery address, with the name the organization gave it. */
  delivery: Address & { name: string };
  paidAt: string | null;
  shippedAt: string | null;
  cancelledAt: string | null;
};

/** A placed order and where its payment page is. */
export type OrderCheckout = { order: Order; paymentUrl: string };

export type OrderPage = {
  items: OrderListItem[];
  total: number;
  nextOffset: number | null;
};

export const orderListQuerySchema = z.object({
  /** An order number, an organization's or a customer's name. */
  q: z.string().trim().max(200).optional(),
  status: z.enum([...ORDER_STATUSES, 'all']).default('all'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type OrderListQueryData = z.output<typeof orderListQuerySchema>;

export const orderStatusSchema = z.object({
  status: z.enum(['shipped', 'cancelled']),
});
export type OrderStatusData = z.output<typeof orderStatusSchema>;
