/**
 * Moves a shipment to its next status and publishes the status event (US-DHL-04).
 *
 * @module shipments/advanceShipment
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient, Shipment } from '../generated/prisma/client.js';
import { notifyShipmentsChanged } from '../lib/live.js';
import type { DhlEvent, ShipmentBase } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { type ShipmentWithHistory, WITH_HISTORY } from './shipmentResource.js';
import { type AdvancedStatus, nextStatus } from './shipmentStatus.js';

/** What happened to an advance, so the caller can answer each case differently. */
export type AdvanceResult =
  | { outcome: 'NOT_FOUND' }
  /** The shipment cannot be advanced; `message` says why. Nothing was saved. */
  | { outcome: 'REFUSED'; message: string }
  | { outcome: 'ADVANCED'; shipment: ShipmentWithHistory };

/** The ShipmentBase fields of a saved shipment, which every shipment event has. */
export function toShipmentBase(shipment: Shipment): ShipmentBase {
  return {
    shipment_id: shipment.shipmentId,
    tracking_number: shipment.trackingNumber,
    request_id: shipment.requestId,
    leg: shipment.leg,
    reference_type: shipment.referenceType,
    reference_id: shipment.referenceId,
    is_redelivery: shipment.isRedelivery,
  };
}

/**
 * The event for a shipment that moved to `status` at `at`:
 * `shipment.picked_up`, `shipment.in_transit` or `shipment.delivered`.
 *
 * It has the same `correlation_id` as the `shipment.registered` of the
 * shipment. There is no `causation_id`: the change comes from the DHL
 * frontend, not from another message.
 */
export function statusEvent(shipment: Shipment, status: AdvancedStatus, at: Date): DhlEvent {
  const envelope = {
    event_id: randomUUID(),
    event_version: 1,
    occurred_at: at.toISOString(),
    producer: 'DHL',
    correlation_id: shipment.correlationId,
  } as const;
  const base = toShipmentBase(shipment);

  switch (status) {
    case 'PICKED_UP':
      return { ...envelope, event_type: RoutingKey.SHIPMENT_PICKED_UP, data: { ...base, picked_up_at: at.toISOString() } };
    case 'IN_TRANSIT':
      return { ...envelope, event_type: RoutingKey.SHIPMENT_IN_TRANSIT, data: base };
    case 'DELIVERED':
      return { ...envelope, event_type: RoutingKey.SHIPMENT_DELIVERED, data: { ...base, delivered_at: at.toISOString() } };
  }
}

/**
 * Moves a shipment one step along REGISTERED -> PICKED_UP -> IN_TRANSIT ->
 * DELIVERED (US-DHL-04 AC1-AC3). The next status is calculated from the
 * current one, so a step can never be skipped (US-DHL-04 AC4).
 *
 * The new status, a SHIPMENT_EVENT with the time (US-DHL-04 AC5) and the
 * status event in the outbox are saved in one transaction (US-DHL-13 AC1).
 * The outbox relay publishes the event later. Every open table hears that the
 * shipment changed (US-DHL-05 AC2).
 *
 * A delivered or failed shipment is refused, and nothing is saved or
 * published then. The update only goes through while the status is still the
 * one that was read, so two clicks at the same moment cannot both advance it:
 * the second one is refused as well.
 *
 * @param db - Prisma client of the DHL database.
 * @param trackingNumber - The tracking number of the shipment.
 * @returns `ADVANCED` with the shipment and its history, `NOT_FOUND` or `REFUSED`.
 */
export async function advanceShipment(db: PrismaClient, trackingNumber: string): Promise<AdvanceResult> {
  const shipment = await db.shipment.findUnique({ where: { trackingNumber }, include: WITH_HISTORY });
  if (!shipment) return { outcome: 'NOT_FOUND' };

  const step = nextStatus(shipment.status, shipment.events);
  if ('refused' in step) {
    const message =
      step.refused === 'DELIVERED'
        ? `Shipment ${trackingNumber} is already delivered`
        : `Shipment ${trackingNumber} failed and cannot be advanced; the Control Tower can request a re-delivery`;
    return { outcome: 'REFUSED', message };
  }

  const advancedAt = new Date();
  const event = statusEvent(shipment, step.next, advancedAt);

  const advanced = await db.$transaction(async (tx) => {
    const { count } = await tx.shipment.updateMany({
      where: { shipmentId: shipment.shipmentId, status: shipment.status },
      data: { status: step.next },
    });
    if (count === 0) return null;

    await tx.shipmentEvent.create({
      data: { shipmentId: shipment.shipmentId, eventType: step.next, occurredAt: advancedAt },
    });
    await tx.outboxEvent.create({
      data: {
        eventId: event.event_id,
        eventType: event.event_type,
        correlationId: event.correlation_id,
        payload: JSON.stringify(event),
        createdAt: advancedAt,
      },
    });
    return tx.shipment.findUniqueOrThrow({ where: { shipmentId: shipment.shipmentId }, include: WITH_HISTORY });
  });

  if (!advanced) {
    return { outcome: 'REFUSED', message: `Shipment ${trackingNumber} was changed at the same time; reload it and try again` };
  }

  console.log(`Shipment ${trackingNumber} advanced from ${shipment.status} to ${step.next} (${shipment.leg})`);
  notifyShipmentsChanged();
  return { outcome: 'ADVANCED', shipment: advanced };
}
