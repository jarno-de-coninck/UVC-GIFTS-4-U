/**
 * Tests for the transport request of a print job that is ready to ship (US-PZ-03 AC1 + AC3).
 *
 * @module tests/printJobs/transportRequest
 */
import { describe, it, expect } from '@jest/globals';
import type { PrintJob } from '../../src/generated/prisma/client.js';
import { TransportRequestedData } from '../../src/messaging/schemas.js';
import { PRINTZ_ADDRESS, transportRequestedData } from '../../src/printJobs/transportRequest.js';
import { ORDER_ID, PRINT_JOB_ID } from '../messaging/fixtures.js';

const job = {
  printJobId: PRINT_JOB_ID,
  orderId: ORDER_ID,
  isPriority: true,
  shipToStreet: 'Edisonweg 4',
  shipToPostalCode: '4382 NW',
  shipToCity: 'Vlissingen',
  shipToCountry: 'NL',
} as PrintJob;
const parcel = { weight_kg: 0.87, volume_cm3: 4100 };
const readyAt = new Date('2026-12-17T10:00:00Z');

describe('transportRequestedData', () => {
  it('matches the transport.requested contract', () => {
    expect(TransportRequestedData.safeParse(transportRequestedData(job, parcel, readyAt)).success).toBe(true);
  });

  it('goes from PRINTZ to the delivery address of the job, for its order', () => {
    expect(transportRequestedData(job, parcel, readyAt)).toMatchObject({
      leg: 'PRINTZ_TO_CUSTOMER',
      reference_type: 'ORDER',
      reference_id: ORDER_ID,
      origin: PRINTZ_ADDRESS,
      destination: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
      parcel,
      is_priority: true,
      requested_pickup_date: '2026-12-17T10:00:00.000Z',
    });
  });

  it('gives every request its own request_id, so DHL never mixes up two requests', () => {
    expect(transportRequestedData(job, parcel, readyAt).request_id).not.toBe(transportRequestedData(job, parcel, readyAt).request_id);
  });
});
