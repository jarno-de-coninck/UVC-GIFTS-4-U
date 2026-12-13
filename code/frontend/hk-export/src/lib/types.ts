import type { RestockOrderStatus } from './status.js';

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
