/**
 * Test data for component tests. Every later AC adds its field to `order()`.
 *
 * @module tests/helpers/testData
 */
import type { StockItem, TrackedOrder } from '../../src/lib/types.js';

/** A TrackedOrder as the API returns it, for component tests. */
export const order = (overrides: Partial<TrackedOrder> = {}): TrackedOrder => ({
  order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  order_number: 'G4U-2026-000123',
  customer_type: 'B2C',
  skus: ['MUG-WHT-330ML-001'],
  current_status: 'PRINTING',
  promised_delivery_date: '2026-12-02T17:00:00.000Z',
  last_updated_at: '2026-11-26T14:03:00.000Z',
  responsible_partner: 'PRINTZ',
  open_exceptions: [],
  ...overrides
});

/** A StockItem as the API returns it, for component tests. */
export const stockItem = (overrides: Partial<StockItem> = {}): StockItem => ({
  sku: 'MUG-WHT-330ML-001',
  product_name: 'Mug',
  current_stock: 48,
  ...overrides
});
