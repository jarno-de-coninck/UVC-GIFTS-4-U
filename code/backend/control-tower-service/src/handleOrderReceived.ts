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
    items: { order_item_id: string; sku: string }[];
    /** ISO 8601 timestamp, for example `2026-12-02T17:00:00Z` */
    promised_delivery_date: string;
  };
}

/**
 * Saves the order from an `order.received` event as a new tracked order with status `ORDER_RECEIVED`
 * and the Warehouse as responsible partner, together with one tracked order item per product.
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
      promisedDeliveryDate: new Date(event.data.promised_delivery_date),
      // A new order waits for the warehouse to reserve its stock. connect finds the partner by name, so no id in the code
      responsiblePartner: { connect: { name: 'WAREHOUSE' } },
      // Nested create: the order and its items are saved together, or not at all
      items: { create: event.data.items.map((item) => ({ id: item.order_item_id, sku: item.sku })) },
    },
  });
}
