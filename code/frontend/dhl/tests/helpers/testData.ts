/**
 * Test data for component tests.
 *
 * @module tests/helpers/testData
 */
import type { Shipment } from '../../src/lib/types.js';

/** A Shipment as the API returns it. */
export const shipment = (overrides: Partial<Shipment> = {}): Shipment => ({
  shipment_id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a',
  tracking_number: 'DHL-K7QW2M9XRT',
  leg: 'PRINTZ_TO_CUSTOMER',
  reference_type: 'ORDER',
  reference_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  status: 'REGISTERED',
  van_type: 'SMALL_VAN',
  van_count: 1,
  expected_delivery_date: '2026-12-14T14:00:00.000Z',
  ...overrides
});

/** A second shipment, for tests with more than one row. */
export const otherShipment = (overrides: Partial<Shipment> = {}): Shipment =>
  shipment({ shipment_id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', tracking_number: 'DHL-ABCDEFGH23', ...overrides });
