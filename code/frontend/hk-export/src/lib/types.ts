import type { RestockOrderStatus } from './status.js';

/** The category of a scenario: the restock order has a quantity, quality or time problem (API Message Design). */
export type ProblemDimension = 'QUANTITY' | 'QUALITY' | 'TIME';

/** The body of `POST /restock-orders/{restock_order_id}/scenarios/delay` (products/api-specification.md). */
export type DelayRequest = {
  reason: string;
  problem_dimension: ProblemDimension;
  /** 1 or more: how many days later the order is delivered */
  delay_days: number;
};

/** The SupplierRestockOrder resource of the HK Export API (products/api-specification.md), without its exceptions. */
export type RestockOrder = {
  restock_order_id: string;
  sku: string;
  quantity_ordered: number;
  quantity_dispatched: number;
  status: RestockOrderStatus;
  /** ISO 8601 timestamp, for example `2026-12-16T10:00:00.000Z` */
  expected_delivery_date: string;
  /** ISO 8601 timestamp of when HK received the order */
  created_at: string;
  /** ISO 8601 timestamp; null until the order is dispatched */
  dispatched_at: string | null;
};
