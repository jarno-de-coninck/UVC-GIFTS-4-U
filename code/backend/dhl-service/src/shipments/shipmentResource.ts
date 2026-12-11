/**
 * The Shipment resource of the DHL API (products/api-specification.md).
 *
 * @module shipments/shipmentResource
 */
import type { Prisma, Shipment, ShipmentEvent } from '../generated/prisma/client.js';
import { estimateVans, type VanType } from './vanEstimate.js';

/** Loads the history of a shipment with it, oldest first. */
export const WITH_HISTORY = {
  events: { orderBy: { occurredAt: 'asc' } },
} as const satisfies Prisma.ShipmentInclude;

/** A shipment as the database returns it, with its SHIPMENT_EVENT rows. */
export type ShipmentWithHistory = Shipment & { events: ShipmentEvent[] };

/**
 * Turns a database row into the Shipment the API returns: the `SHIPMENT`
 * columns in `snake_case`, plus `van_type` and `van_count` and `history` with
 * its `SHIPMENT_EVENT` rows, oldest first. Dates are ISO 8601 strings in UTC.
 *
 * The van estimate is calculated from the weight and volume, as the API
 * specification says, with the current van capacity table (US-DHL-03 AC3).
 *
 * @param shipment - The shipment with its `events`.
 * @param vanTypes - The van capacity table, from `loadVanTypes`.
 * @throws When the van capacity table is empty.
 */
export function toShipmentResource(shipment: ShipmentWithHistory, vanTypes: VanType[]) {
  const weightKg = shipment.weightKg.toNumber();
  const volumeCm3 = shipment.volumeCm3.toNumber();
  const vans = estimateVans(weightKg, volumeCm3, vanTypes);

  return {
    shipment_id: shipment.shipmentId,
    tracking_number: shipment.trackingNumber,
    request_id: shipment.requestId,
    correlation_id: shipment.correlationId,
    leg: shipment.leg,
    reference_type: shipment.referenceType,
    reference_id: shipment.referenceId,
    is_redelivery: shipment.isRedelivery,
    origin_address: shipment.originAddress,
    origin_country: shipment.originCountry,
    destination_address: shipment.destinationAddress,
    destination_country: shipment.destinationCountry,
    weight_kg: weightKg,
    volume_cm3: volumeCm3,
    status: shipment.status,
    van_type: vans.vanType,
    van_count: vans.vanCount,
    expected_delivery_date: shipment.expectedDeliveryDate.toISOString(),
    created_at: shipment.createdAt.toISOString(),
    history: shipment.events.map((event) => ({
      event_id: event.eventId,
      event_type: event.eventType,
      exception_type: event.exceptionType,
      problem_dimension: event.problemDimension,
      reason: event.reason,
      revised_delivery_date: event.revisedDeliveryDate?.toISOString() ?? null,
      occurred_at: event.occurredAt.toISOString(),
    })),
  };
}

/** The Shipment resource of the DHL API. */
export type ShipmentResource = ReturnType<typeof toShipmentResource>;
