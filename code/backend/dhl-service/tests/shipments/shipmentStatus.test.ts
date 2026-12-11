/**
 * Tests for {@link nextStatus} (US-DHL-04 AC1-AC4).
 *
 * @module tests/shipments/shipmentStatus
 */
import { describe, it, expect } from '@jest/globals';
import type { ShipmentStatus } from '../../src/generated/prisma/client.js';
import { type AdvancedStatus, nextStatus } from '../../src/shipments/shipmentStatus.js';

/** A history with these statuses, oldest first. */
const history = (...statuses: ShipmentStatus[]) => statuses.map((eventType) => ({ eventType }));

describe('nextStatus', () => {
  it.each<[ShipmentStatus, AdvancedStatus]>([
    ['REGISTERED', 'PICKED_UP'],
    ['PICKED_UP', 'IN_TRANSIT'],
    ['IN_TRANSIT', 'DELIVERED'],
  ])('moves a %s shipment to %s, one step at a time', (status, next) => {
    expect(nextStatus(status, history('REGISTERED'))).toEqual({ next });
  });

  it('refuses a delivered shipment (US-DHL-04 AC4)', () => {
    expect(nextStatus('DELIVERED', history('REGISTERED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'))).toEqual({
      refused: 'DELIVERED',
    });
  });

  it('refuses a failed shipment, which is delivered again as a new shipment', () => {
    expect(nextStatus('FAILED', history('REGISTERED', 'PICKED_UP', 'FAILED'))).toEqual({ refused: 'FAILED' });
  });

  it('continues a delayed shipment from the last step it reached', () => {
    expect(nextStatus('DELAYED', history('REGISTERED', 'PICKED_UP', 'DELAYED'))).toEqual({ next: 'IN_TRANSIT' });
  });

  it('continues a shipment delayed twice from the last step it reached', () => {
    expect(nextStatus('DELAYED', history('REGISTERED', 'DELAYED', 'PICKED_UP', 'IN_TRANSIT', 'DELAYED'))).toEqual({
      next: 'DELIVERED',
    });
  });

  it('picks up a shipment delayed before pickup', () => {
    expect(nextStatus('DELAYED', history('REGISTERED', 'DELAYED'))).toEqual({ next: 'PICKED_UP' });
  });
});
