/**
 * Handles restock orders coming from the warehouse.
 *
 * @module consumers/RestockOrderConsumer
 */
import { z } from 'zod';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { RestockOrderedEvent } from '../messaging/schemas.js';
import { expectedDeliveryDate } from '../restock/deliveryDate.js';

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as { event_id?: unknown; data?: { restock_order_id?: unknown } };
  return `event_id ${String(eventId ?? 'unknown')}, restock_order_id ${String(data?.restock_order_id ?? 'unknown')}`;
};

/**
 * Saves every valid incoming restock order as confirmed.
 *
 * HK confirms an order as soon as it arrives (HK-FR002), so there is no
 * separate "received" status. Extra restock orders from the Control Tower
 * arrive the same way: the warehouse turns them into a `restock.ordered`
 * with `trigger_type` `MANUAL`. The database is injected so tests can use
 * their own test database.
 */
export class RestockOrderConsumer {
  /** @param db - Prisma client of the HK database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `restock.ordered` message and saves it with status
   * `CONFIRMED` and an expected delivery date of order date + 14 days.
   *
   * An invalid message is logged and not saved (US-HK-01 AC3). It resolves
   * normally, so the message is acked and not redelivered: it would fail the
   * same way every time.
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When saving fails for another reason than a duplicate.
   */
  async handle(message: unknown): Promise<void> {
    const result = RestockOrderedEvent.safeParse(message);
    if (!result.success) {
      console.error(`Rejected restock order (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`);
      return;
    }

    await this.save(result.data);
  }

  /** Saves a valid restock order; a duplicate `restock_order_id` is ignored. */
  private async save({ data }: RestockOrderedEvent): Promise<void> {
    const orderDate = new Date();

    try {
      await this.db.supplierRestockOrder.create({
        data: {
          restockOrderId: data.restock_order_id,
          sku: data.sku,
          quantityOrdered: data.quantity_ordered,
          status: 'CONFIRMED',
          createdAt: orderDate,
          expectedDeliveryDate: expectedDeliveryDate(orderDate),
        },
      });
    } catch (error) {
      // restock_order_id is the primary key: a duplicate means this order was already saved
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        console.log(`Restock order ${data.restock_order_id} was already saved, ignoring the duplicate`);
        return;
      }
      throw error;
    }

    console.log(`Restock order ${data.restock_order_id} saved as CONFIRMED (${data.trigger_type}, ${data.quantity_ordered} × ${data.sku})`);
  }
}
