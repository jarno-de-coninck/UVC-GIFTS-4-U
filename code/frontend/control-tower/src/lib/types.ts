import type { OrderStatus } from './status.js';
import type { Partner } from './partners.js';
import type { ExceptionType } from './exceptions.js';

/** The OrderException resource of the Control Tower API: a problem a partner reported on an order. */
export type OrderException = {
  exception_id: string;
  exception_type: ExceptionType;
  /** ISO 8601 timestamp of the new expected delivery date of a delay; null for other exceptions */
  revised_delivery_date: string | null;
};

/** The TrackedOrder resource of the Control Tower API (products/api-specification.md). */
export type TrackedOrder = {
  order_id: string;
  order_number: string;
  customer_type: 'B2B' | 'B2C';
  /** The SKU of every product in the order */
  skus: string[];
  /** The latest happy flow step of the order */
  current_status: OrderStatus;
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00.000Z` */
  promised_delivery_date: string;
  /** ISO 8601 timestamp of the latest event about the order */
  last_updated_at: string;
  /** The partner that has to act next; null for an order without one */
  responsible_partner: Partner | null;
  /** The exceptions that are not resolved, oldest first */
  open_exceptions: OrderException[];
};

/** The OrderEvent resource of the Control Tower API: one event in the timeline of an order. */
export type OrderEvent = {
  event_id: string;
  /** The event type of the message, for example `print.started` */
  event_type: string;
  /** ISO 8601 timestamp of when it happened at the partner */
  occurred_at: string;
};

/** The StockItem resource of the Control Tower API: the last known stock of one SKU. */
export type StockItem = {
  sku: string;
  product_name: string;
  /** What is left to sell */
  current_stock: number;
};
