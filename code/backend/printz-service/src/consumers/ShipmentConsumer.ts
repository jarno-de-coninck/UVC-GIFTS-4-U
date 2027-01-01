/**
 * Handles the deliveries DHL reports, to know when the blanks of an order have arrived.
 *
 * @module consumers/ShipmentConsumer
 */
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { notifyPrintJobsChanged } from '../lib/live.js';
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

/** What a delivery did, for the log. */
type DeliveryOutcome = { kind: 'DUPLICATE' } | { kind: 'WAITING' } | { kind: 'QUEUED'; printJobId: string };

/**
 * Queues a print job once DHL has delivered its blanks.
 *
 * A print job is saved as `WAITING_FOR_BLANKS` (see PrintRequestConsumer) and
 * may only be printed after `shipment.delivered` with leg `WAREHOUSE_TO_PRINTZ`
 * (products/api-message-design.md, Happy flow step 3). The warehouse sends one
 * blanks shipment per print job, and a reprint gets its own, so one delivery
 * queues one job. The database is injected so tests can use their own test database.
 */
export class ShipmentConsumer {
  /** @param db - Prisma client of the PRINTZ database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `shipment.delivered` message and, for blanks, saves the
   * delivery and queues the job they are for.
   *
   * - A delivery on another leg, such as a parcel to a customer, is not about
   *   PRINTZ's blanks, so it changes nothing.
   * - The oldest job of the order that waits for blanks becomes `QUEUED`, and
   *   the delivery is linked to it.
   * - When no job of the order waits for blanks, its print order has not
   *   arrived yet: the delivery is saved without a job, and PrintRequestConsumer
   *   queues the job as soon as its print order arrives. This also covers the
   *   blanks of a reprint that arrive before the reprint's print order.
   * - The same delivery twice (same tracking number) changes nothing.
   * - An invalid message is logged and resolves normally, so it is acked and
   *   not redelivered: it would fail the same way every time.
   *
   * The delivery and the job are saved in one transaction. No event is
   * published: the event contract has none for `QUEUED`.
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When saving fails.
   */
  async handle(message: unknown): Promise<void> {
    const result = ShipmentDeliveredEvent.safeParse(message);
    if (!result.success) {
      console.error(`Rejected delivery (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`);
      return;
    }

    const { leg, reference_id: orderId, tracking_number: trackingNumber, delivered_at: deliveredAt } = result.data.data;
    if (leg !== 'WAREHOUSE_TO_PRINTZ') return;

    const outcome = await this.db.$transaction(async (tx): Promise<DeliveryOutcome> => {
      if (await tx.blanksDelivery.findUnique({ where: { trackingNumber } })) return { kind: 'DUPLICATE' };

      const job = await tx.printJob.findFirst({
        where: { orderId, status: 'WAITING_FOR_BLANKS' },
        orderBy: { createdAt: 'asc' },
      });
      if (job) {
        await tx.printJob.update({ where: { printJobId: job.printJobId }, data: { status: 'QUEUED' } });
      }
      await tx.blanksDelivery.create({
        data: { trackingNumber, orderId, deliveredAt: new Date(deliveredAt), printJobId: job?.printJobId },
      });
      return job ? { kind: 'QUEUED', printJobId: job.printJobId } : { kind: 'WAITING' };
    });

    const blanks = `Blanks ${trackingNumber} of order ${orderId}`;
    if (outcome.kind === 'DUPLICATE') {
      console.log(`${blanks} were already delivered, ignoring the duplicate`);
    } else if (outcome.kind === 'WAITING') {
      console.log(`${blanks} delivered before their print order: saved until it arrives`);
    } else {
      console.log(`${blanks} delivered: print job ${outcome.printJobId} queued`);
      notifyPrintJobsChanged();
    }
  }
}
