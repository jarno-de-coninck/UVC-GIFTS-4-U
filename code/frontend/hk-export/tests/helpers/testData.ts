/**
 * Test data for component tests.
 *
 * @module tests/helpers/testData
 */
import type { RestockOrder } from '../../src/lib/types.js';

/** A RestockOrder as the API returns it, for component tests. */
export const restockOrder = (overrides: Partial<RestockOrder> = {}): RestockOrder => ({
  restock_order_id: 'aaaaaaaa-1111-4111-8111-111111111111',
  sku: 'MUG-WHT-330ML-001',
  quantity_ordered: 50,
  quantity_dispatched: 0,
  status: 'CONFIRMED',
  expected_delivery_date: '2026-12-16T10:00:00.000Z',
  created_at: '2026-12-02T10:00:00.000Z',
  dispatched_at: null,
  ...overrides
});
