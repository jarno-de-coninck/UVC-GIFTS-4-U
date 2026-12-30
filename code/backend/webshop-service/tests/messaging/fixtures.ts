/**
 * Valid examples of the events the webshop receives and publishes, from the API Message Design.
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

/** A valid `order.received` of a guest, as the webshop publishes it. */
export const validOrderReceived = {
  event_id: '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10',
  event_type: 'order.received' as const,
  event_version: 1 as const,
  occurred_at: '2026-12-30T10:00:00.000Z',
  producer: 'WEBSHOP' as const,
  correlation_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  data: {
    order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
    order_number: 'G4U-2026-000123',
    customer_id: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12',
    customer_type: 'B2C' as const,
    is_priority: false,
    items: [
      {
        order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b',
        sku: 'MUG-WHT-330ML-001',
        quantity: 2,
        personalisation: { type: 'TEXT' as const, text: 'Happy birthday' },
      },
    ],
    delivery_address: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
    promised_delivery_date: '2027-01-05T10:00:00.000Z',
    placed_at: '2026-12-30T10:00:00.000Z',
  },
};
