/**
 * Handles the deliveries DHL reports, to know when the blanks of an order have arrived.
 *
 * @module consumers/ShipmentConsumer
 */
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { ShipmentDeliveredEvent } from '../messaging/incomingSchemas.js';

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as { event_id?: unknown; data?: { reference_id?: unknown } };
  return `event_id ${String(eventId ?? 'unknown')}, reference_id ${String(data?.reference_id ?? 'unknown')}`;
};

/**
 * Queues the print jobs of an order once DHL has delivered its blanks.
 *
 * A print job is saved as `WAITING_FOR_BLANKS` (see PrintRequestConsumer) and
 * may only be printed after `shipment.delivered` with leg `WAREHOUSE_TO_PRINTZ`
 * (products/api-message-design.md, Happy flow step 3). The database is
 * injected so tests can use their own test database.
 */
export class ShipmentConsumer {
  /** @param db - Prisma client of the PRINTZ database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `shipment.delivered` message and, for the blanks of an
   * order, moves every job of that order that waits for them to `QUEUED`.
   *
   * - A delivery on another leg, such as a parcel to a customer, is not about
   *   PRINTZ's blanks, so it changes nothing.
   * - The same delivery twice changes nothing the second time: the jobs are no
   *   longer waiting.
   * - A delivery before its `print.requested` can happen after a restart, when
   *   both queues are handled at the same time. Then it throws, so `consume`
   *   tries it again a moment later, once the print job is saved.
   * - An invalid message is logged and resolves normally, so it is acked and
   *   not redelivered: it would fail the same way every time.
   *
   * No event is published: the event contract has none for `QUEUED`.
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When the order has no print job yet, or saving fails.
   */
  async handle(message: unknown): Promise<void> {
    const result = ShipmentDeliveredEvent.safeParse(message);
    if (!result.success) {
      console.error(`Rejected delivery (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`);
      return;
    }

    const { leg, reference_id: orderId, tracking_number: trackingNumber } = result.data.data;
    if (leg !== 'WAREHOUSE_TO_PRINTZ') return;

    const { count } = await this.db.printJob.updateMany({
      where: { orderId, status: 'WAITING_FOR_BLANKS' },
      data: { status: 'QUEUED' },
    });
    if (count > 0) {
      console.log(`Blanks of order ${orderId} delivered (${trackingNumber}): ${count} print job(s) queued`);
      return;
    }

    if (await this.db.printJob.count({ where: { orderId } })) {
      console.log(`Blanks of order ${orderId} delivered again (${trackingNumber}): its print jobs were already queued`);
      return;
    }
    throw new Error(`Blanks of order ${orderId} delivered (${trackingNumber}), but its print.requested has not arrived yet`);
  }
}
