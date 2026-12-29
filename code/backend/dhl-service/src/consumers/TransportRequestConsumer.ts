/**
 * Handles transport requests from the Warehouse, PRINTZ, HK Export and the Webshop.
 *
 * @module consumers/TransportRequestConsumer
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Prisma, type PrismaClient, type Shipment } from '../generated/prisma/client.js';
import { notifyShipmentsChanged } from '../lib/live.js';
import { type ShipmentRegisteredEvent, TransportRequestedEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { formatAddress } from '../shipments/address.js';
import { expectedDeliveryDate } from '../shipments/deliveryDate.js';
import { newTrackingNumber } from '../shipments/trackingNumber.js';
import { estimateVans, loadVanTypes, type VanEstimate } from '../shipments/vanEstimate.js';

/** How often a new tracking number is tried when the generated one is already taken. */
const MAX_TRACKING_NUMBER_ATTEMPTS = 3;

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as { event_id?: unknown; data?: { request_id?: unknown } };
  return `request_id ${String(data?.request_id ?? 'unknown')}, event_id ${String(eventId ?? 'unknown')}`;
};

/**
 * Saves every valid incoming transport request as a new shipment
 * (US-DHL-01 AC1-AC3) and rejects invalid ones (US-DHL-01 AC4). For every
 * new shipment, `shipment.registered` goes into the outbox (US-DHL-02 AC3).
 *
 * The same consumer handles every leg: the leg, reference and addresses come
 * from the message. The database and the tracking number generator are
 * injected so tests can use their own test database and predictable numbers.
 */
export class TransportRequestConsumer {
  /**
   * @param db - Prisma client of the DHL database.
   * @param generateTrackingNumber - Makes a new tracking number; random by default.
   */
  constructor(
    private readonly db: PrismaClient,
    private readonly generateTrackingNumber: () => string = newTrackingNumber,
  ) {}

  /**
   * Validates one `transport.requested` message and saves it as a shipment
   * with status `REGISTERED`, a unique tracking number (US-DHL-02 AC1) and a
   * link to its order, restock order or return through `reference_type` and
   * `reference_id` (US-DHL-02 AC2). The van estimate is calculated from the
   * van capacity table (US-DHL-03) and sent in `shipment.registered`. Every
   * open table hears about the new shipment (US-DHL-05 AC2).
   *
   * An invalid message, for example one without `weight_kg` or `volume_cm3`,
   * is logged and nothing is saved (US-DHL-01 AC4). It resolves normally, so
   * `consume` acks it and it is not redelivered: it would fail the same way
   * every time.
   *
   * @param message - The parsed message body, not trusted yet.
   * @returns The saved shipment, or `null` when the message was rejected.
   * @throws When saving fails.
   */
  async handle(message: unknown): Promise<Shipment | null> {
    const result = TransportRequestedEvent.safeParse(message);
    if (!result.success) {
      console.error(
        `Rejected transport request (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`,
      );
      return null;
    }

    const { data } = result.data;
    const vans = estimateVans(data.parcel.weight_kg, data.parcel.volume_cm3, await loadVanTypes(this.db));
    const shipment = await this.save(result.data, vans);

    console.log(
      `Shipment ${shipment.trackingNumber} registered for ${data.leg} (${data.reference_type} ${data.reference_id}), ${vans.vanCount} × ${vans.vanType}, expected ${shipment.expectedDeliveryDate.toISOString()}`,
    );
    notifyShipmentsChanged();
    return shipment;
  }

  /**
   * Saves the shipment, its first SHIPMENT_EVENT and a `shipment.registered`
   * in the outbox in one transaction (US-DHL-13 AC1): there is never a
   * shipment without its first history row or without its event, or the
   * other way around. The outbox relay publishes the event later.
   *
   * Tries again with a new tracking number when the generated one is
   * already taken (unique index on `tracking_number`); the failed attempt
   * is rolled back as a whole.
   */
  private async save(request: TransportRequestedEvent, vans: VanEstimate): Promise<Shipment> {
    const { data } = request;
    const registeredAt = new Date();
    const deliveryDate = expectedDeliveryDate(data.leg, new Date(data.requested_pickup_date));

    for (let attempt = 1; ; attempt++) {
      const shipmentId = randomUUID();
      const trackingNumber = this.generateTrackingNumber();
      const registered: ShipmentRegisteredEvent = {
        event_id: randomUUID(),
        event_type: RoutingKey.SHIPMENT_REGISTERED,
        event_version: 1,
        occurred_at: registeredAt.toISOString(),
        producer: 'DHL',
        // The order, restock order or (for a return) order the requester correlates on
        correlation_id: request.correlation_id,
        causation_id: request.event_id,
        data: {
          shipment_id: shipmentId,
          tracking_number: trackingNumber,
          request_id: data.request_id,
          leg: data.leg,
          reference_type: data.reference_type,
          reference_id: data.reference_id,
          is_redelivery: false,
          expected_delivery_date: deliveryDate.toISOString(),
          van_type: vans.vanType,
          van_count: vans.vanCount,
        },
      };

      try {
        const [shipment] = await this.db.$transaction([
          this.db.shipment.create({
            data: {
              shipmentId,
              trackingNumber,
              requestId: data.request_id,
              correlationId: request.correlation_id,
              referenceType: data.reference_type,
              referenceId: data.reference_id,
              leg: data.leg,
              originAddress: formatAddress(data.origin),
              originCountry: data.origin.country,
              destinationAddress: formatAddress(data.destination),
              destinationCountry: data.destination.country,
              weightKg: data.parcel.weight_kg,
              volumeCm3: data.parcel.volume_cm3,
              status: 'REGISTERED',
              expectedDeliveryDate: deliveryDate,
              createdAt: registeredAt,
              events: { create: { eventType: 'REGISTERED', occurredAt: registeredAt } },
            },
          }),
          this.db.outboxEvent.create({
            data: {
              eventId: registered.event_id,
              eventType: registered.event_type,
              correlationId: registered.correlation_id,
              payload: JSON.stringify(registered),
              createdAt: registeredAt,
            },
          }),
        ]);
        return shipment;
      } catch (error) {
        // shipment_id and event_id are fresh UUIDs, so a duplicate can only be the tracking number
        const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!duplicate || attempt >= MAX_TRACKING_NUMBER_ATTEMPTS) throw error;
      }
    }
  }
}
