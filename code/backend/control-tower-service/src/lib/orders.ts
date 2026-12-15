/**
 * Lookups of orders shared by the handlers.
 *
 * @module lib/orders
 */
import { prisma } from './prisma.js';
import type { EventEnvelope } from '../events.js';
import type { TrackedOrder } from '../generated/prisma/client.js';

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
