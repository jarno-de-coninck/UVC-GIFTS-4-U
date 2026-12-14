/**
 * Handles the events about restock orders of the Warehouse at Hong Kong Novelty Goods (US-CT-24),
 * and DHL's events on the restock leg from Hong Kong to the Warehouse.
 * They use the restock order id as correlation_id, so they never touch a customer order.
 *
 * @module handleRestock
 */
import {
  exceptionEventSchema,
  restockConfirmedSchema,
  restockDelayedSchema,
  restockOrderedSchema,
  type EventEnvelope,
} from './events.js';
import { prisma } from './lib/prisma.js';
import { RestockStatus } from './generated/prisma/enums.js';
// Type-only, so it makes no import loop with handlers.ts at runtime
import type { Handler } from './handlers.js';

/** The steps of a restock order in order: schema.prisma declares them in this order, so keep it that way. */
const RESTOCK_FLOW = Object.values(RestockStatus);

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
 * - A confirmation older than the saved state keeps the saved date, so a late one never undoes a delay or moves a restock in transit back.
 *   A restock order that is still ORDERED does become CONFIRMED, and one that DHL moved on without a date gets the date.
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

    // A newer delay was handled first: its date stays, but the restock order is still confirmed.
    // Only from ORDERED, so a late confirmation never moves a restock in transit back
    const { count: confirmedLate } = await tx.restockOrder.updateMany({
      where: { restockOrderId: restock_order_id, status: 'ORDERED' },
      data: { status: 'CONFIRMED' },
    });
    if (confirmedLate > 0) return;

    // A newer DHL event moved it on first: no date is saved yet, so the late confirmation still gives it one
    const { count: datedLate } = await tx.restockOrder.updateMany({
      where: { restockOrderId: restock_order_id, expectedDeliveryDate: null },
      data: { expectedDeliveryDate: confirmation.expectedDeliveryDate },
    });
    if (datedLate > 0) return;

    // Not updated: the restock order has a newer state (kept by the empty update), or restock.ordered has not arrived yet
    await tx.restockOrder.upsert({
      where: { restockOrderId: restock_order_id },
      update: {},
      create: { restockOrderId: restock_order_id, sku, quantityOrdered: quantity_ordered, ...confirmation },
    });
  });
}

/**
 * Saves a dispatch delay of Hong Kong Novelty Goods: the revised date replaces the expected delivery date,
 * and the reason is saved. The status stays as it is: a delayed restock order is still confirmed.
 *
 * - A delay older than the saved state changes nothing, so a late one never undoes a newer date.
 * - A delay for a restock order that is not saved is skipped with a warning: it has no quantity to save the restock order with.
 *
 * @param event - The received restock.delayed event.
 * @throws {ZodError} When the data has no valid restock_order_id or exception with a reason and revised_date. Nothing is saved then.
 */
export async function handleRestockDelayed(event: EventEnvelope): Promise<void> {
  const { restock_order_id, exception } = restockDelayedSchema.parse(event.data);
  const occurredAt = new Date(event.occurred_at);

  // Only when nothing newer is saved (products/api-message-design.md, Reliability: messages can arrive late)
  const { count } = await prisma.restockOrder.updateMany({
    where: { restockOrderId: restock_order_id, lastUpdatedAt: { lte: occurredAt } },
    data: { expectedDeliveryDate: new Date(exception.revised_date), delayReason: exception.reason, lastUpdatedAt: occurredAt },
  });
  if (count === 0) {
    console.warn(`restock.delayed not applied to restock order ${restock_order_id}: it is unknown or has a newer state`);
  }
}

/**
 * Builds a handler that moves the restock order of a DHL event to `status` (factory function), e.g. IN_TRANSIT (US-CT-24 AC4).
 *
 * - Only forward, so a late event never moves the restock order back (e.g. "in transit" after "delivered").
 * - It saves the event as the newest state, so a late restock.confirmed can't move an order in transit back to CONFIRMED.
 *   A late event that still moves the order forward keeps the newer time of what was saved.
 * - A restock order the Control Tower doesn't know is skipped with a warning: it has no SKU or quantity to save it with.
 *
 * @param status - The status the restock order gets.
 */
export function setRestockStatus(status: RestockStatus): Handler {
  return async (event) => {
    const restockOrderId = event.correlation_id;
    const occurredAt = new Date(event.occurred_at);
    const earlier = { in: RESTOCK_FLOW.slice(0, RESTOCK_FLOW.indexOf(status)) };

    const { count } = await prisma.restockOrder.updateMany({
      where: { restockOrderId, status: earlier, lastUpdatedAt: { lte: occurredAt } },
      data: { status, lastUpdatedAt: occurredAt },
    });
    if (count > 0) return;
    const { count: movedLate } = await prisma.restockOrder.updateMany({ where: { restockOrderId, status: earlier }, data: { status } });
    if (movedLate > 0) return;

    if (!(await prisma.restockOrder.findUnique({ where: { restockOrderId } }))) {
      console.warn(`Unknown restock order ${restockOrderId}: ${event.event_type} not applied`);
    }
  };
}

/**
 * Saves a DHL delay or failure on the restock leg on its restock order, instead of as an issue of a customer order:
 * the reason, and the revised date when DHL gives one (a lost package has none). The status stays as it is.
 * Unlike restock.delayed, DHL's events have no restock_order_id in their data, so the id comes from correlation_id.
 * As in handleRestockDelayed, a problem older than the saved state changes nothing.
 *
 * @param event - The received shipment.delayed or shipment.failed event on leg SUPPLIER_TO_WAREHOUSE.
 * @throws {ZodError} When the data has no valid exception. Nothing is saved then.
 */
export async function handleRestockShipmentProblem(event: EventEnvelope): Promise<void> {
  const { exception } = exceptionEventSchema.parse(event.data);
  const occurredAt = new Date(event.occurred_at);

  // Only when nothing newer is saved (products/api-message-design.md, Reliability: messages can arrive late)
  const { count } = await prisma.restockOrder.updateMany({
    where: { restockOrderId: event.correlation_id, lastUpdatedAt: { lte: occurredAt } },
    data: {
      delayReason: exception.reason,
      ...(exception.revised_date && { expectedDeliveryDate: new Date(exception.revised_date) }),
      lastUpdatedAt: occurredAt,
    },
  });
  if (count === 0) {
    console.warn(`${event.event_type} not applied to restock order ${event.correlation_id}: it is unknown or has a newer state`);
  }
}
