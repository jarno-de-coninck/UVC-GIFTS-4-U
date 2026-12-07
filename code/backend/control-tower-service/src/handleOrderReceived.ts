/**
 * Handles the `order.received` event from the webshop.
 *
 * @module handleOrderReceived
 */
import { prisma } from './lib/prisma.js';
import type { OrderReceived } from './events.js';

/**
 * Saves the order from an `order.received` event as a new tracked order with status `ORDER_RECEIVED`
 * and the Warehouse as responsible partner, together with one tracked order item per product.
 *
 * @param order - The data of the order.received event.
 */
export async function handleOrderReceived(order: OrderReceived): Promise<void> {
  await prisma.trackedOrder.create({
    data: {
      orderId: order.order_id,
      orderNumber: order.order_number,
      customerType: order.customer_type,
      currentStatus: 'ORDER_RECEIVED',
      promisedDeliveryDate: new Date(order.promised_delivery_date),
      // A new order waits for the warehouse to reserve its stock. connect finds the partner by name, so no id in the code
      responsiblePartner: { connect: { name: 'WAREHOUSE' } },
      // Nested create: the order and its items are saved together, or not at all
      items: { create: order.items.map((item) => ({ id: item.order_item_id, sku: item.sku })) },
    },
  });
}
