/**
 * Handles restock orders coming from the warehouse.
 *
 * @module consumers/RestockOrderConsumer
 */
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { expectedDeliveryDate } from '../restock/deliveryDate.js';

/**
 * The fields HK uses from a `restock.ordered` event (API Message Design).
 *
 * Extra restock orders from the Control Tower arrive the same way: the
 * warehouse turns them into a `restock.ordered` with `trigger_type` `MANUAL`.
 */
export interface RestockOrderedMessage {
  event_id: string;
  data: {
    restock_order_id: string;
    sku: string;
    quantity_ordered: number;
    trigger_type: 'AUTOMATIC' | 'MANUAL';
  };
}

/**
 * Saves every incoming restock order as confirmed.
 *
 * HK confirms an order as soon as it arrives (HK-FR002), so there is no
 * separate "received" status. The database is injected so tests can use
 * their own test database.
 */
export class RestockOrderConsumer {
  /** @param db - Prisma client of the HK database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Saves one restock order with status `CONFIRMED` and an expected delivery
   * date of order date + 14 days.
   *
   * Proof of concept: the message is trusted to be a {@link RestockOrderedMessage};
   * validating it is #287.
   *
   * @param message - The parsed `restock.ordered` event.
   * @throws When saving fails for another reason than a duplicate.
   */
  async handle(message: unknown): Promise<void> {
    const { restock_order_id: restockOrderId, sku, quantity_ordered, trigger_type } = (message as RestockOrderedMessage).data;
    const orderDate = new Date();

    try {
      await this.db.supplierRestockOrder.create({
        data: {
          restockOrderId,
          sku,
          quantityOrdered: quantity_ordered,
          status: 'CONFIRMED',
          createdAt: orderDate,
          expectedDeliveryDate: expectedDeliveryDate(orderDate),
        },
      });
    } catch (error) {
      // restock_order_id is the primary key: a duplicate means this order was already saved
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        console.log(`Restock order ${restockOrderId} was already saved, ignoring the duplicate`);
        return;
      }
      throw error;
    }

    console.log(`Restock order ${restockOrderId} saved as CONFIRMED (${trigger_type}, ${quantity_ordered} × ${sku})`);
  }
}
