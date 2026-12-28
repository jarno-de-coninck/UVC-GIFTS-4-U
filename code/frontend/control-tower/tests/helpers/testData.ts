/**
 * Test data for component tests. Every later AC adds its field to `order()`.
 *
 * @module tests/helpers/testData
 */
import type { OrderEvent, OrderException, OrderReturn, Page, RestockOverview, StockItem, TrackedOrder } from '../../src/lib/types.js';
// Its own line, so it doesn't touch the import above that other branches also change
import type { Notification, PartnerProblem } from '../../src/lib/types.js';
import type { ListedException } from '../../src/lib/types.js';

/** An open OrderException as the API returns it, for component tests: a lost package from DHL, so without a revised date. */
export const orderException = (overrides: Partial<OrderException> = {}): OrderException => ({
  exception_id: '7d1e4b2a-3c5f-4e6a-9b8c-0d2e4f6a8b1c',
  exception_type: 'LOST_PACKAGE',
  revised_delivery_date: null,
  sku: null,
  expected_restock_date: null,
  created_at: '2026-11-27T08:00:00.000Z',
  responsible_partner: 'DHL',
  ...overrides
});

/** A new issue in the list of all issues as the API returns it, for component tests: {@link orderException} with its order. */
export const listedException = (overrides: Partial<ListedException> = {}): ListedException => ({
  ...orderException(),
  order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  order_number: 'G4U-2026-000123',
  reason: 'Not scanned for three days',
  follow_up_status: 'OPEN',
  assigned_to: null,
  ...overrides
});

/** A TrackedOrder as the API returns it, for component tests. */
export const order = (overrides: Partial<TrackedOrder> = {}): TrackedOrder => ({
  order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  order_number: 'G4U-2026-000123',
  customer_type: 'B2C',
  is_priority: false,
  skus: ['MUG-WHT-330ML-001'],
  items: [{ order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', sku: 'MUG-WHT-330ML-001', quantity: 1 }],
  current_status: 'PRINTING',
  promised_delivery_date: '2026-12-02T17:00:00.000Z',
  last_updated_at: '2026-11-26T14:03:00.000Z',
  responsible_partner: 'PRINTZ',
  open_exceptions: [],
  latest_return: null,
  notes: null,
  is_flagged: false,
  ...overrides
});

/** A StockItem as the API returns it, for component tests. */
export const stockItem = (overrides: Partial<StockItem> = {}): StockItem => ({
  sku: 'MUG-WHT-330ML-001',
  product_name: 'Mug',
  current_stock: 48,
  reorder_point: 20,
  is_stock_risk: false,
  ...overrides
});

/** The newest return of an order as the API returns it, for component tests: assessed, as in the example of US-CT-12 AC1. */
export const orderReturn = (overrides: Partial<OrderReturn> = {}): OrderReturn => ({
  return_id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  step: 'ASSESSED',
  reason: 'WRONG_PRINT',
  outcome: 'REPRINT',
  ...overrides
});

/** A confirmed RestockOverview without a delay, as the API returns it, for component tests. */
export const restockOverview = (overrides: Partial<RestockOverview> = {}): RestockOverview => ({
  restock_order_id: '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24',
  sku: 'MUG-WHT-330ML-001',
  quantity_ordered: 500,
  status: 'CONFIRMED',
  expected_delivery_date: '2026-12-10T12:00:00.000Z',
  delay_reason: null,
  last_updated_at: '2026-11-26T15:03:00.000Z',
  ...overrides
});

/** An OrderEvent as the API returns it, for component tests. */
export const orderEvent = (overrides: Partial<OrderEvent> = {}): OrderEvent => ({
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'order.received',
  occurred_at: '2026-11-26T14:03:00.000Z',
  producer: 'WEBSHOP',
  payload: {},
  ...overrides
});

/** A PartnerProblem as the API returns it, for component tests: a parcel that DHL lost. */
export const partnerProblem = (overrides: Partial<PartnerProblem> = {}): PartnerProblem => ({
  event_id: '2b1d7c9e-4f11-4c7e-9a0e-5f0c3a528a1e',
  kind: 'ERROR',
  exception_type: 'LOST_PACKAGE',
  reason: 'Not scanned for three days',
  occurred_at: '2026-11-27T08:00:00.000Z',
  order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  order_number: 'G4U-2026-000123',
  sku: null,
  ...overrides
});

/** An unread Notification as the API returns it,for component tests: a parcel that DHL lost. */
export const notification = (overrides: Partial<Notification> = {}): Notification => ({
  notification_id: '0c9d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
  order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  order_number: 'G4U-2026-000123',
  exception_type: 'LOST_PACKAGE',
  message: 'Not scanned for three days',
  responsible_partner: 'DHL',
  is_read: false,
  sent_at: '2026-11-29T09:00:00.000Z',
  ...overrides
});

/** The first page of open orders as the API returns it, with these orders as the only ones. */
export const ordersPage = (...orders: TrackedOrder[]): Page<TrackedOrder> => ({
  data: orders,
  page: 1,
  page_size: 25,
  total: orders.length
});
