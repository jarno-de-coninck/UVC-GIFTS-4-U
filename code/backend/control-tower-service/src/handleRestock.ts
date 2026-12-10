/**
 * Handles the events about restock orders of the Warehouse at Hong Kong Novelty Goods (US-CT-24).
 * They use the restock order id as correlation_id, so they never touch a customer order.
 *
 * @module handleRestock
 */
import { restockOrderedSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Saves a new restock order with its SKU, quantity and status ORDERED.
 * A restock order that is already saved stays as it is, so a duplicate or late restock.ordered changes nothing.
 *
 * @param event - The received restock.ordered event.
 * @throws {ZodError} When the data has no valid restock_order_id, sku or quantity_ordered. Nothing is saved then.
 */
export async function handleRestockOrdered(event: EventEnvelope): Promise<void> {
  const { restock_order_id, sku, quantity_ordered } = restockOrderedSchema.parse(event.data);
  await prisma.restockOrder.upsert({
    where: { restockOrderId: restock_order_id },
    // Already saved: messages can arrive twice or late (products/api-message-design.md, Reliability), so the status never moves back
    update: {},
    create: {
      restockOrderId: restock_order_id,
      sku,
      quantityOrdered: quantity_ordered,
      status: 'ORDERED',
      lastUpdatedAt: new Date(event.occurred_at),
    },
  });
}
