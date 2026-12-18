/**
 * Valid examples of every event HK receives and publishes, following the API Message Design.
 *
 * Tests copy one and break a single field, so each test shows exactly which
 * field makes an event invalid.
 *
 * @module tests/messaging/fixtures
 */
const RESTOCK_ORDER_ID = 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f';

const envelope = (eventType: string) => ({
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: eventType,
  event_version: 1,
  occurred_at: '2026-12-02T10:00:00Z',
  producer: 'HK_EXPORT',
  correlation_id: RESTOCK_ORDER_ID,
});

/** The event HK receives; it comes from the warehouse, so not from HK_EXPORT. */
export const restockOrdered = () => ({
  ...envelope('restock.ordered'),
  producer: 'WAREHOUSE',
  data: {
    restock_order_id: RESTOCK_ORDER_ID,
    sku: 'MUG-WHT-330ML-001',
    quantity_ordered: 50,
    trigger_type: 'AUTOMATIC',
    requested_delivery_date: '2026-12-16T10:00:00Z',
  },
});

export const restockConfirmed = () => ({
  ...envelope('restock.confirmed'),
  data: {
    restock_order_id: RESTOCK_ORDER_ID,
    sku: 'MUG-WHT-330ML-001',
    quantity_ordered: 50,
    expected_delivery_date: '2026-12-16T10:00:00Z',
  },
});

export const restockDispatched = () => ({
  ...envelope('restock.dispatched'),
  data: {
    restock_order_id: RESTOCK_ORDER_ID,
    sku: 'MUG-WHT-330ML-001',
    quantity_ordered: 50,
    quantity_dispatched: 30,
    is_partial: true,
    dispatched_at: '2026-12-05T08:30:00Z',
    problem_dimension: 'QUANTITY',
  },
});

export const restockDelayed = () => ({
  ...envelope('restock.delayed'),
  data: {
    restock_order_id: RESTOCK_ORDER_ID,
    sku: 'MUG-WHT-330ML-001',
    exception: {
      exception_type: 'DISPATCH_DELAY',
      problem_dimension: 'TIME',
      reason: 'Container ship delayed',
      revised_date: '2026-12-23T10:00:00Z',
    },
  },
});

export const transportRequested = () => ({
  ...envelope('transport.requested'),
  data: {
    request_id: 'c3e8f1a2-4b6d-4e7f-8a9b-0c1d2e3f4a5b',
    leg: 'SUPPLIER_TO_WAREHOUSE',
    reference_type: 'RESTOCK_ORDER',
    reference_id: RESTOCK_ORDER_ID,
    origin: { street: '12 Nathan Road', postal_code: '999077', city: 'Hong Kong', country: 'HK' },
    destination: { street: 'Industrieweg 1', postal_code: '4301 AA', city: 'Zierikzee', country: 'NL' },
    parcel: { weight_kg: 120.5, volume_cm3: 450000 },
    is_priority: false,
    requested_pickup_date: '2026-12-05T08:00:00Z',
  },
});
