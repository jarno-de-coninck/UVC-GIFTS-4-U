/**
 * Tests for {@link expectedDeliveryDate}: the transit time per leg.
 *
 * @module tests/shipments/deliveryDate
 */
import { describe, it, expect } from '@jest/globals';
import { expectedDeliveryDate } from '../../src/shipments/deliveryDate.js';

/** Thursday 10 December 2026, 14:00 UTC. */
const THURSDAY = new Date('2026-12-10T14:00:00Z');
/** Friday 11 December 2026, 14:00 UTC. */
const FRIDAY = new Date('2026-12-11T14:00:00Z');
/** Saturday 12 December 2026, 14:00 UTC. */
const SATURDAY = new Date('2026-12-12T14:00:00Z');

describe('expectedDeliveryDate', () => {
  it('delivers from Hong Kong to the warehouse 14 days after pickup', () => {
    expect(expectedDeliveryDate('SUPPLIER_TO_WAREHOUSE', FRIDAY)).toEqual(new Date('2026-12-25T14:00:00Z'));
  });

  it('counts the 14 days across a year boundary', () => {
    expect(expectedDeliveryDate('SUPPLIER_TO_WAREHOUSE', new Date('2026-12-28T09:00:00Z'))).toEqual(
      new Date('2027-01-11T09:00:00Z'),
    );
  });

  it('delivers from the warehouse to PRINTZ on the same day, both are in Middelburg', () => {
    expect(expectedDeliveryDate('WAREHOUSE_TO_PRINTZ', FRIDAY)).toEqual(FRIDAY);
  });

  it('delivers to the customer the next working day', () => {
    expect(expectedDeliveryDate('PRINTZ_TO_CUSTOMER', THURSDAY)).toEqual(FRIDAY);
  });

  it('skips the weekend: picked up on Friday means delivered on Monday', () => {
    expect(expectedDeliveryDate('PRINTZ_TO_CUSTOMER', FRIDAY)).toEqual(new Date('2026-12-14T14:00:00Z'));
  });

  it('delivers a parcel picked up on Saturday on Monday', () => {
    expect(expectedDeliveryDate('PRINTZ_TO_CUSTOMER', SATURDAY)).toEqual(new Date('2026-12-14T14:00:00Z'));
  });

  it('brings a return to the warehouse the next working day', () => {
    expect(expectedDeliveryDate('CUSTOMER_TO_WAREHOUSE', FRIDAY)).toEqual(new Date('2026-12-14T14:00:00Z'));
  });

  it('does not change the pickup date it was given', () => {
    const pickup = new Date(FRIDAY);
    expectedDeliveryDate('PRINTZ_TO_CUSTOMER', pickup);

    expect(pickup).toEqual(FRIDAY);
  });
});
