/**
 * Valid examples of the messages PRINTZ receives, following the API Message Design.
 *
 * Tests copy one and change a single field, so each test shows exactly which
 * field it is about.
 *
 * @module tests/messaging/fixtures
 */
export const PRINT_JOB_ID = '3c9a1f2e-7b4d-4e8a-9f1c-2d3e4f5a6b7c';
export const ORDER_ID = '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e';
export const EVENT_ID = '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11';

/** A new print order from the warehouse with two order lines: a photo mug and a T-shirt with a text. */
export const printRequested = () => ({
  event_id: EVENT_ID,
  event_type: 'print.requested',
  event_version: 1,
  occurred_at: '2026-12-11T10:00:00Z',
  producer: 'WAREHOUSE',
  correlation_id: ORDER_ID,
  data: {
    print_job_id: PRINT_JOB_ID,
    order_id: ORDER_ID,
    order_number: 'G4U-2026-000123',
    is_priority: false,
    is_reprint: false,
    items: [
      {
        order_item_id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
        sku: 'MUG-WHT-330ML-001',
        quantity: 2,
        personalisation: { type: 'PHOTO', asset_url: 'https://cdn.gifts4u.local/uploads/photo-123.jpg' },
      },
      {
        order_item_id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
        sku: 'TSH-BLK-M-001',
        quantity: 1,
        personalisation: { type: 'TEXT', text: 'Happy birthday!' },
      },
    ],
    ship_to: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
    required_ready_date: '2026-12-16T00:00:00Z',
  },
});
