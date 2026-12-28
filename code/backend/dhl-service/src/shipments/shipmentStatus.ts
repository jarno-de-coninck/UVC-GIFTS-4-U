/**
 * Which status a shipment moves to when it is advanced (US-DHL-04).
 *
 * @module shipments/shipmentStatus
 */
import type { ShipmentStatus } from '../generated/prisma/client.js';

/** The statuses `/advance` can move a shipment to. */
export type AdvancedStatus = 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';

/**
 * The normal path of a shipment (API specification, Shipment):
 * REGISTERED -> PICKED_UP -> IN_TRANSIT -> DELIVERED. Each status has exactly
 * one next status, so a step can never be skipped (US-DHL-04 AC4).
 */
const NEXT_STATUS: Record<'REGISTERED' | AdvancedStatus, AdvancedStatus | null> = {
  REGISTERED: 'PICKED_UP',
  PICKED_UP: 'IN_TRANSIT',
  IN_TRANSIT: 'DELIVERED',
  DELIVERED: null,
};

const isOnNormalPath = (status: ShipmentStatus): status is keyof typeof NEXT_STATUS => status in NEXT_STATUS;

/** The next status, or why the shipment cannot be advanced. */
export type NextStatus = { next: AdvancedStatus } | { refused: 'DELIVERED' | 'FAILED' };

/**
 * Calculates the next status of a shipment from its current status; the
 * caller cannot choose it.
 *
 * A `DELAYED` shipment is still on its way, so it continues from the last
 * status of the normal path in its history: a delay does not skip or repeat a
 * step. A `DELIVERED` shipment has no next status, and neither has a `FAILED`
 * one: DHL delivers it again as a new shipment when the Control Tower asks for
 * a re-delivery.
 *
 * @param status - The current status of the shipment.
 * @param history - The SHIPMENT_EVENT rows of the shipment, oldest first.
 */
export function nextStatus(status: ShipmentStatus, history: readonly { eventType: ShipmentStatus }[]): NextStatus {
  if (status === 'FAILED') return { refused: 'FAILED' };

  // Every shipment starts with a REGISTERED row, so a delayed one always has a status on the normal path
  const reached = isOnNormalPath(status)
    ? status
    : (history.map((event) => event.eventType).filter(isOnNormalPath).pop() ?? 'REGISTERED');

  const next = NEXT_STATUS[reached];
  return next ? { next } : { refused: 'DELIVERED' };
}
