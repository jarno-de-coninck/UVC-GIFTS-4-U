/**
 * Valid examples of the messages PRINTZ receives and publishes, following the API Message Design.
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

/** DHL delivered the blanks of the order above at PRINTZ. */
export const shipmentDelivered = () => ({
  event_id: '6e5d4c3b-2a19-4f8e-9d7c-6b5a4f3e2d1c',
  event_type: 'shipment.delivered',
  event_version: 1,
  occurred_at: '2026-12-12T14:00:00Z',
  producer: 'DHL',
  correlation_id: ORDER_ID,
  data: {
    shipment_id: '2f3e4d5c-6b7a-4891-8a0b-1c2d3e4f5a6b',
    tracking_number: 'JVGL0612345678901234',
    request_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    leg: 'WAREHOUSE_TO_PRINTZ',
    reference_type: 'ORDER',
    reference_id: ORDER_ID,
    is_redelivery: false,
    delivered_at: '2026-12-12T14:00:00Z',
  },
});

/** The envelope of an event PRINTZ publishes, about the order of the print job above. */
const printzEnvelope = (eventType: string) => ({
  event_id: '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d',
  event_type: eventType,
  event_version: 1,
  occurred_at: '2026-12-16T09:00:00Z',
  producer: 'PRINTZ',
  correlation_id: ORDER_ID,
});

const printJobBase = { print_job_id: PRINT_JOB_ID, order_id: ORDER_ID, is_reprint: false };

export const printStarted = () => ({
  ...printzEnvelope('print.started'),
  data: { ...printJobBase, expected_ready_date: '2026-12-16T00:00:00Z' },
});

export const printCompleted = () => ({
  ...printzEnvelope('print.completed'),
  data: { ...printJobBase, quantity_printed: 3 },
});

export const printReadyToShip = () => ({
  ...printzEnvelope('print.ready_to_ship'),
  data: { ...printJobBase, parcel: { weight_kg: 0.87, volume_cm3: 4100 }, ready_at: '2026-12-16T14:00:00Z' },
});

export const printDelayed = () => ({
  ...printzEnvelope('print.delayed'),
  data: {
    ...printJobBase,
    exception: {
      exception_type: 'MACHINE_BREAKDOWN',
      problem_dimension: 'TIME',
      reason: 'Print head broken',
      revised_date: '2026-12-18T00:00:00Z',
    },
  },
});

export const printFailed = () => ({
  ...printzEnvelope('print.failed'),
  data: {
    ...printJobBase,
    exception: { exception_type: 'PRINT_FAILED', problem_dimension: 'QUALITY', reason: 'Photo printed blurry' },
  },
});

export const transportRequested = () => ({
  ...printzEnvelope('transport.requested'),
  data: {
    request_id: 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f7a',
    leg: 'PRINTZ_TO_CUSTOMER',
    reference_type: 'ORDER',
    reference_id: ORDER_ID,
    origin: { street: 'Industrieweg 10', postal_code: '4338 PG', city: 'Middelburg', country: 'NL' },
    destination: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
    parcel: { weight_kg: 0.87, volume_cm3: 4100 },
    is_priority: false,
    requested_pickup_date: '2026-12-17T08:00:00Z',
  },
});
