/**
 * Lookups of orders shared by the handlers and the services.
 *
 * @module lib/orders
 */
import { prisma } from './prisma.js';
import type { EventEnvelope } from '../events.js';
import type { Prisma, TrackedOrder } from '../generated/prisma/client.js';

/**
 * The overview only lists open orders: an order is open until it is delivered, and again while
 * a return of it has no agreed outcome yet (US-CT-11 AC8) or while it is flagged (US-CT-25 AC1).
 */
export const openOrders = {
  OR: [{ currentStatus: { not: 'DELIVERED' } }, { returns: { some: { outcome: null } } }, { isFlagged: true }],
} satisfies Prisma.TrackedOrderWhereInput;

/**
 * The order an event is about, or null with a warning when the Control Tower doesn't know it (US-CT-08 AC10).
 * The handler then changes nothing; logEvent still saves the event, without an order.
 *
 * @param event - The received event; its correlation_id is the order id.
 */
export async function findKnownOrder(event: EventEnvelope): Promise<TrackedOrder | null> {
  const order = await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } });
  if (!order) console.warn(`Unknown order ${event.correlation_id}: ${event.event_type} not applied`);
  return order;
}
