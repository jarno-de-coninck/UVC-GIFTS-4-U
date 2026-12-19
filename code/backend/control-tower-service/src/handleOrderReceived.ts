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
 * @param occurredAt - When the order was received: the first "last update" of the order.
 */
export async function handleOrderReceived(order: OrderReceived, occurredAt: Date): Promise<void> {
  await prisma.trackedOrder.upsert({
    where: { orderId: order.order_id },
    // Already saved by an earlier try that failed before the event log: the retry leaves it as it is
    update: {},
    create: {
      orderId: order.order_id,
      orderNumber: order.order_number,
      customerType: order.customer_type,
      isPriority: order.is_priority,
      currentStatus: 'ORDER_RECEIVED',
      promisedDeliveryDate: new Date(order.promised_delivery_date),
      placedAt: new Date(order.placed_at),
      // The event time, not now(): logEvent only moves the last update forward from here
      lastUpdatedAt: occurredAt,
      // A new order waits for the warehouse to reserve its stock. connect finds the partner by name, so no id in the code
      responsiblePartner: { connect: { name: 'WAREHOUSE' } },
      // Nested create: the order and its items are saved together, or not at all
      items: { create: order.items.map((item) => ({ id: item.order_item_id, sku: item.sku, quantity: item.quantity })) },
    },
  });
}
