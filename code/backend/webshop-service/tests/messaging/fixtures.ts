/**
 * A valid example of the event the webshop receives, from the API Message Design.
 *
 * @module tests/messaging/fixtures
 */

/** A valid `stock.level_changed` as the warehouse sends it. */
export const validStockLevelChanged = {
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'stock.level_changed' as const,
  event_version: 1 as const,
  occurred_at: '2026-12-07T14:00:00Z',
  producer: 'WAREHOUSE' as const,
  correlation_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  data: {
    sku: 'MUG-WHT-330ML-001',
    product_name: 'Mug White 330ml',
    quantity_on_hand: 200,
    quantity_reserved: 20,
    quantity_available: 180,
    reorder_point: 100,
    physical_store_stock: 30,
    quantity_delta: -5,
  },
};
