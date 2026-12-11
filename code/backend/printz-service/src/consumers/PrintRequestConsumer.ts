/**
 * Handles print orders coming from the warehouse.
 *
 * @module consumers/PrintRequestConsumer
 */
import { z } from 'zod';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { PrintRequestedEvent } from '../messaging/incomingSchemas.js';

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
 * Saves every valid incoming print order as a print job that waits for its blanks.
 *
 * A reprint arrives the same way: the warehouse sends a new `print.requested`
 * with `is_reprint` true. The database is injected so tests can use their own
 * test database.
 */
export class PrintRequestConsumer {
  /** @param db - Prisma client of the PRINTZ database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `print.requested` message and saves it as a print job with
   * status `WAITING_FOR_BLANKS` (US-PZ-01 AC1).
   *
   * The job is not `QUEUED` yet: PRINTZ can only print it once DHL has
   * delivered the blanks (`shipment.delivered`, leg `WAREHOUSE_TO_PRINTZ`).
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
   * Prisma writes the job and its items in one transaction (a nested create),
   * so there is never a print job without its order lines.
   */
  private async save({ data }: PrintRequestedEvent): Promise<void> {
    try {
      await this.db.printJob.create({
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
          status: 'WAITING_FOR_BLANKS',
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
    } catch (error) {
      // print_job_id is the primary key: a duplicate means this print order was already saved
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        console.log(`Print job ${data.print_job_id} was already saved, ignoring the duplicate`);
        return;
      }
      throw error;
    }

    console.log(
      `Print job ${data.print_job_id} saved as WAITING_FOR_BLANKS (order ${data.order_number}, ${data.items.length} item(s)${data.is_reprint ? ', reprint' : ''})`,
    );
  }
}
