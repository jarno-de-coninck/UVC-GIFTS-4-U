/**
 * Handles the `order.received` event from the webshop.
 *
 * @module handleOrderReceived
 */
import { prisma } from './lib/prisma.js';

/**
 * The parts of an `order.received` event (products/api-message-design.md) the Control Tower uses so far.
 * More fields are added per acceptance criterion.
 */
export interface OrderReceivedEvent {
  data: {
    order_id: string;
    order_number: string;
    customer_type: 'B2B' | 'B2C';
  };
}

/**
 * Saves the order from an `order.received` event as a new tracked order with status `ORDER_RECEIVED`.
 *
 * @param event - The received event.
 */
export async function handleOrderReceived(event: OrderReceivedEvent): Promise<void> {
  await prisma.trackedOrder.create({
    data: {
      orderId: event.data.order_id,
      orderNumber: event.data.order_number,
      customerType: event.data.customer_type,
      currentStatus: 'ORDER_RECEIVED',
    },
  });
}
