/**
 * Unit tests for {@link expectedDeliveryDate} (US-HK-02 AC1, HK-FR002) and
 * {@link revisedDeliveryDate} (US-HK-07 AC1).
 *
 * @module tests/restock/deliveryDate
 */
import { describe, it, expect } from '@jest/globals';
import { expectedDeliveryDate, revisedDeliveryDate } from '../../src/restock/deliveryDate.js';

describe('expectedDeliveryDate', () => {
  it('is the order date + 14 days', () => {
    expect(expectedDeliveryDate(new Date('2026-12-02T10:15:00Z'))).toEqual(new Date('2026-12-16T10:15:00Z'));
  });

  it('crosses a month and year boundary', () => {
    expect(expectedDeliveryDate(new Date('2026-12-25T08:00:00Z'))).toEqual(new Date('2027-01-08T08:00:00Z'));
  });

  it('handles a leap year', () => {
    expect(expectedDeliveryDate(new Date('2028-02-20T00:00:00Z'))).toEqual(new Date('2028-03-05T00:00:00Z'));
  });

  it('does not change the order date', () => {
    const orderDate = new Date('2026-12-02T10:15:00Z');

    expectedDeliveryDate(orderDate);

    expect(orderDate).toEqual(new Date('2026-12-02T10:15:00Z'));
  });
});

describe('revisedDeliveryDate', () => {
  it('is the expected delivery date + the delay in days', () => {
    expect(revisedDeliveryDate(new Date('2026-12-16T10:15:00Z'), 5)).toEqual(new Date('2026-12-21T10:15:00Z'));
  });

  it('crosses a month and year boundary', () => {
    expect(revisedDeliveryDate(new Date('2026-12-28T08:00:00Z'), 7)).toEqual(new Date('2027-01-04T08:00:00Z'));
  });
});
