/**
 * Entry point for every event the Control Tower receives.
 *
 * @module handleEvent
 */
import type { EventEnvelope } from './events.js';
import { handlers } from './handlers.js';
import { prisma } from './lib/prisma.js';
import { EventCategory } from './generated/prisma/enums.js';

/**
 * Runs the handler for the event's type, then saves the event in the event log.
 * Event types without a handler are only logged.
 *
 * @param event - The received message.
 */
export async function handleEvent(event: EventEnvelope): Promise<void> {
  await handlers[event.event_type]?.(event);
  // After the handler, so order.received is linked to the order it just created
  await logEvent(event);
}

/** Saves the event in the event log, linked to its order when the Control Tower knows that order. */
async function logEvent(event: EventEnvelope): Promise<void> {
  const order = await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } });
  await prisma.orderEvent.create({
    data: {
      eventId: event.event_id,
      eventType: event.event_type,
      category: categoryOf(event.event_type),
      occurredAt: new Date(event.occurred_at),
      payload: event.data,
      partner: { connect: { name: event.producer } },
      ...(order && { order: { connect: { orderId: order.orderId } } }),
    },
  });
}

/**
 * The category of an event type is its prefix, e.g. `print.started` → `PRINT`.
 *
 * @throws {Error} When the prefix is not an {@link EventCategory}, so the message is rejected instead of logged wrongly.
 */
function categoryOf(eventType: string): EventCategory {
  const prefix = eventType.split('.')[0].toUpperCase();
  if (!isEventCategory(prefix)) throw new Error(`Unknown event category for event type "${eventType}"`);
  return prefix;
}

/** Type guard: true when the value is one of the {@link EventCategory} values. */
const isEventCategory = (value: string): value is EventCategory => Object.hasOwn(EventCategory, value);
