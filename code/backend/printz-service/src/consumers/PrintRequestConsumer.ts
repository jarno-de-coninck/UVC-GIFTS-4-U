/**
 * Handles print orders coming from the warehouse.
 *
 * @module consumers/PrintRequestConsumer
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { findScheduledDate } from '../capacity/dailyCapacity.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { PrintRequestedEvent } from '../messaging/incomingSchemas.js';
import { RoutingKey } from '../messaging/topology.js';

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as { event_id?: unknown; data?: { print_job_id?: unknown } };
  return `event_id ${String(eventId ?? 'unknown')}, print_job_id ${String(data?.print_job_id ?? 'unknown')}`;
};

/**
 * Refuses a reprint of an order PRINTZ never printed (US-PZ-05 AC3): it is
 * not saved, and a `print.failed` goes to the outbox, so the Control Tower
 * sees on the order why the reprint is not printed.
 *
 * @param tx - The transaction that would have saved the reprint.
 * @param data - The refused reprint.
 * @param now - When it was refused.
 */
async function refuseReprint(tx: Prisma.TransactionClient, data: PrintRequestedEvent['data'], now = new Date()): Promise<void> {
  const failed = {
    event_id: randomUUID(),
    event_type: RoutingKey.PRINT_FAILED,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'PRINTZ',
    correlation_id: data.order_id,
    data: {
      print_job_id: data.print_job_id,
      order_id: data.order_id,
      is_reprint: true,
      exception: {
        exception_type: 'PRINT_FAILED',
        problem_dimension: 'QUALITY',
        reason: `Reprint refused: PRINTZ has no print job of order ${data.order_number}`,
      },
    },
  } as const;
  await tx.outboxEvent.create({
    data: {
      eventId: failed.event_id,
      eventType: failed.event_type,
      correlationId: failed.correlation_id,
      payload: JSON.stringify(failed),
      createdAt: now,
    },
  });
}

/**
 * Saves every valid incoming print order as a print job that waits for its
 * blanks, or that is queued when its blanks are already there.
 *
 * A reprint arrives the same way: the warehouse sends a new `print.requested`
 * with `is_reprint` true. The database is injected so tests can use their own
 * test database.
 */
export class PrintRequestConsumer {
  /** @param db - Prisma client of the PRINTZ database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `print.requested` message and saves it as a print job
   * (US-PZ-01 AC1).
   *
   * PRINTZ can only print a job once DHL has delivered its blanks
   * (`shipment.delivered`, leg `WAREHOUSE_TO_PRINTZ`), so a new job is
   * `WAITING_FOR_BLANKS`. When those blanks arrived first, ShipmentConsumer
   * saved the delivery without a job, and the new job is `QUEUED` right away.
   *
   * An invalid message is logged and not saved. It resolves normally, so the
   * message is acked and not redelivered: it would fail the same way every time.
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When saving fails for another reason than a duplicate.
   */
  async handle(message: unknown): Promise<void> {
    const result = PrintRequestedEvent.safeParse(message);
    if (!result.success) {
      console.error(`Rejected print order (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`);
      return;
    }

    await this.save(result.data);
  }

  /**
   * Saves a valid print order with all its order lines; a duplicate
   * `print_job_id` is ignored (US-PZ-01 AC3).
   *
   * The job, its items and the link to a delivery that waited for it are
   * written in one transaction, so a delivery is never used for two jobs and
   * there is never a print job without its order lines.
   *
   * The job is planned on the first day from today with free capacity
   * (US-PZ-06 AC2), see {@link findScheduledDate}.
   *
   * A reprint of an order without any print job in PRINTZ is refused (US-PZ-05
   * AC3): a reprint is only asked after the order was delivered, so its
   * original job must be here. It is checked in the same transaction.
   */
  private async save({ data }: PrintRequestedEvent): Promise<void> {
    let saved: { jobStatus: 'WAITING_FOR_BLANKS' | 'QUEUED'; scheduledDate: Date | null } | 'REFUSED';
    try {
      saved = await this.db.$transaction(async (tx) => {
        if (data.is_reprint && !(await tx.printJob.findFirst({ where: { orderId: data.order_id } }))) {
          await refuseReprint(tx, data);
          return 'REFUSED' as const;
        }

        // Blanks of this order that arrived before their print order (see ShipmentConsumer)
        const delivery = await tx.blanksDelivery.findFirst({
          where: { orderId: data.order_id, printJobId: null },
          orderBy: { deliveredAt: 'asc' },
        });
        const jobStatus = delivery ? 'QUEUED' : 'WAITING_FOR_BLANKS';
        // The first day with free capacity (US-PZ-06 AC2), counted in this transaction
        const scheduledDate = await findScheduledDate(tx);

        await tx.printJob.create({
          data: {
            printJobId: data.print_job_id,
            orderId: data.order_id,
            orderNumber: data.order_number,
            isPriority: data.is_priority,
            isReprint: data.is_reprint,
            actionId: data.action_id,
            shipToStreet: data.ship_to.street,
            shipToPostalCode: data.ship_to.postal_code,
            shipToCity: data.ship_to.city,
            shipToCountry: data.ship_to.country,
            status: jobStatus,
            scheduledDate,
            expectedReadyDate: new Date(data.required_ready_date),
            items: {
              create: data.items.map((item) => ({
                orderItemId: item.order_item_id,
                sku: item.sku,
                quantity: item.quantity,
                personalisationType: item.personalisation.type,
                personalisationText: item.personalisation.text,
                personalisationAssetUrl: item.personalisation.asset_url,
              })),
            },
          },
        });
        if (delivery) {
          await tx.blanksDelivery.update({
            where: { trackingNumber: delivery.trackingNumber },
            data: { printJobId: data.print_job_id },
          });
        }
        return { jobStatus, scheduledDate };
      });
    } catch (error) {
      // print_job_id is the primary key: a duplicate means this print order was already saved
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        console.log(`Print job ${data.print_job_id} was already saved, ignoring the duplicate`);
        return;
      }
      throw error;
    }

    if (saved === 'REFUSED') {
      console.error(`Refused reprint ${data.print_job_id}: PRINTZ has no print job of order ${data.order_number}, print.failed written to the outbox`);
      return;
    }
    console.log(
      `Print job ${data.print_job_id} saved as ${saved.jobStatus} (order ${data.order_number}, ${data.items.length} item(s)${data.is_reprint ? ', reprint' : ''}), planned on ${saved.scheduledDate?.toISOString().slice(0, 10) ?? 'no day: every day is full'}`,
    );
  }
}
