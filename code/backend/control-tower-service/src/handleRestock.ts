/**
 * Handles the events about restock orders of the Warehouse at Hong Kong Novelty Goods (US-CT-24).
 * They use the restock order id as correlation_id, so they never touch a customer order.
 *
 * @module handleRestock
 */
import { restockConfirmedSchema, restockOrderedSchema, type EventEnvelope } from './events.js';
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

/**
 * Saves that Hong Kong Novelty Goods confirmed a restock order: status CONFIRMED and the expected delivery date.
 *
 * - A confirmation older than the saved state changes nothing, so a late one never moves a restock in transit back.
 * - A confirmation that arrives before restock.ordered saves the restock order itself: it has every field for it.
 *
 * @param event - The received restock.confirmed event.
 * @throws {ZodError} When the data has no valid restock_order_id, sku, quantity_ordered or expected_delivery_date. Nothing is saved then.
 */
export async function handleRestockConfirmed(event: EventEnvelope): Promise<void> {
  const { restock_order_id, sku, quantity_ordered, expected_delivery_date } = restockConfirmedSchema.parse(event.data);
  const occurredAt = new Date(event.occurred_at);
  const confirmation = { status: 'CONFIRMED', expectedDeliveryDate: new Date(expected_delivery_date), lastUpdatedAt: occurredAt } as const;

  // One transaction: messages are handled in parallel, and a restock.ordered saved between the two steps would lose the confirmation
  await prisma.$transaction(async (tx) => {
    // Only when nothing newer is saved (products/api-message-design.md, Reliability: messages can arrive late)
    const { count } = await tx.restockOrder.updateMany({
      where: { restockOrderId: restock_order_id, lastUpdatedAt: { lte: occurredAt } },
      data: confirmation,
    });
    if (count > 0) return;

    // Not updated: the restock order has a newer state (kept by the empty update), or restock.ordered has not arrived yet
    await tx.restockOrder.upsert({
      where: { restockOrderId: restock_order_id },
      update: {},
      create: { restockOrderId: restock_order_id, sku, quantityOrdered: quantity_ordered, ...confirmation },
    });
  });
}
