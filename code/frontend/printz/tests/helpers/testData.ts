/**
 * Test data for component tests.
 *
 * @module tests/helpers/testData
 */
import type { PrintJob } from '../../src/lib/types.js';

/** A PrintJob as the API returns it, for component tests: a queued B2C job with one mug. */
export const printJob = (overrides: Partial<PrintJob> = {}): PrintJob => ({
  print_job_id: 'aaaaaaaa-1111-4111-8111-111111111111',
  order_id: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e',
  order_number: 'G4U-2026-000123',
  is_priority: false,
  is_reprint: false,
  action_id: null,
  status: 'QUEUED',
  ship_to: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
  scheduled_date: null,
  expected_ready_date: '2026-12-16T10:00:00.000Z',
  created_at: '2026-12-12T10:00:00.000Z',
  completed_at: null,
  items: [
    {
      order_item_id: 'cccccccc-3333-4333-8333-333333333333',
      sku: 'MUG-WHT-330ML-001',
      quantity: 2,
      personalisation: { type: 'TEXT', text: 'Happy birthday' }
    }
  ],
  ...overrides
});
