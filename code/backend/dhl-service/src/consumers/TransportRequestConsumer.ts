/**
 * Handles transport requests from the Warehouse, PRINTZ, HK Export and the Webshop.
 *
 * @module consumers/TransportRequestConsumer
 */
import { z } from 'zod';
import { Prisma, type PrismaClient, type Shipment } from '../generated/prisma/client.js';
import { TransportRequestedEvent, type TransportRequestedData } from '../messaging/schemas.js';
import { formatAddress } from '../shipments/address.js';
import { expectedDeliveryDate } from '../shipments/deliveryDate.js';
import { newTrackingNumber } from '../shipments/trackingNumber.js';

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
 * (US-DHL-01 AC1-AC3) and rejects invalid ones (US-DHL-01 AC4).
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
   * `reference_id` (US-DHL-02 AC2).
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
    const shipment = await this.save(data);

    console.log(
      `Shipment ${shipment.trackingNumber} registered for ${data.leg} (${data.reference_type} ${data.reference_id}), expected ${shipment.expectedDeliveryDate.toISOString()}`,
    );
    return shipment;
  }

  /**
   * Saves the shipment together with its first SHIPMENT_EVENT, so the
   * history always starts with `REGISTERED`. Both are written in one
   * statement, so there is never a shipment without its first event.
   *
   * Tries again with a new tracking number when the generated one is
   * already taken (unique index on `tracking_number`).
   */
  private async save(data: TransportRequestedData): Promise<Shipment> {
    const registeredAt = new Date();

    for (let attempt = 1; ; attempt++) {
      try {
        return await this.db.shipment.create({
          data: {
            trackingNumber: this.generateTrackingNumber(),
            requestId: data.request_id,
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
            expectedDeliveryDate: expectedDeliveryDate(data.leg, new Date(data.requested_pickup_date)),
            createdAt: registeredAt,
            events: { create: { eventType: 'REGISTERED', occurredAt: registeredAt } },
          },
        });
      } catch (error) {
        // shipment_id is a fresh UUID, so a duplicate can only be the tracking number
        const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!duplicate || attempt >= MAX_TRACKING_NUMBER_ATTEMPTS) throw error;
      }
    }
  }
}
