/**
 * Entry point for every event the Control Tower receives.
 *
 * @module handleEvent
 */
import { envelopeSchema, type EventEnvelope } from './events.js';
import { handlers } from './handlers.js';
import { prisma } from './lib/prisma.js';
import { notifyOrdersChanged } from './lib/live.js';
import { EventCategory } from './generated/prisma/enums.js';

/**
 * Checks the envelope, runs the handler for the event's type, saves the event in the event log
 * and tells every open overview that orders changed.
 * An event type without a handler is still saved, with a warning in the log (US-CT-42 AC2).
 * Messages the Control Tower sent itself, such as the command of a partner action, are skipped,
 * and so is a message whose event_id is already in the event log (US-CT-41 AC3), logged as info (US-CT-39 AC5).
 *
 * @param message - The parsed JSON of the received message.
 * @throws {ZodError} When the message does not match the shared event contract. Nothing is saved then.
 */
export async function handleEvent(message: unknown): Promise<void> {
  const event = envelopeSchema.parse(message);
  // The Control Tower also listens to the exchange it sends its commands to; it already saved them as a partner action
  if (event.producer === 'CONTROL_TOWER') return;
  // A message can arrive twice, e.g. again after a restart when the first one was handled but not acked yet
  // (products/api-message-design.md, Reliability): it was already handled, so it changes nothing
  if (await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })) {
    // Info, not an error: nothing went wrong, but the log still shows it (US-CT-39 AC5)
    console.info(`Skipped duplicate event ${event.event_id} (${event.event_type}): already handled`);
    return;
  }
  const handler = handlers[event.event_type];
  if (handler) await handler(event);
  else console.warn(`No handler for event type ${event.event_type}: saved in the event log only`);
  // After the handler, so order.received is linked to the order it just created
  await logEvent(event);
  notifyOrdersChanged();
}

/**
 * Saves the event in the event log, linked to its order when the Control Tower knows that order,
 * and moves the last update of that order forward to the time of the event.
 */
async function logEvent(event: EventEnvelope): Promise<void> {
  const occurredAt = new Date(event.occurred_at);
  // Only forward: messages can arrive late (products/api-message-design.md, Reliability).
  // Changes nothing for an unknown order or an older event
  await prisma.trackedOrder.updateMany({
    where: { orderId: event.correlation_id, lastUpdatedAt: { lt: occurredAt } },
    data: { lastUpdatedAt: occurredAt },
  });
  const order = await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } });
  await prisma.orderEvent.create({
    data: {
      eventId: event.event_id,
      eventType: event.event_type,
      category: categoryOf(event.event_type),
      occurredAt,
      payload: event.data,
      partner: { connect: { name: event.producer } },
      ...(order && { order: { connect: { orderId: order.orderId } } }),
    },
  });
}

/**
 * The category of an event type is its prefix, e.g. `print.started` → `PRINT`,
 * or `OTHER` when the prefix is not an {@link EventCategory}, so a new kind of event is saved too (US-CT-42 AC2).
 * Also used for the commands the Control Tower sends itself, which go in the event log of their order (US-CT-30 AC4).
 */
export function categoryOf(eventType: string): EventCategory {
  const prefix = eventType.split('.')[0].toUpperCase();
  return isEventCategory(prefix) ? prefix : 'OTHER';
}

/** Type guard: true when the value is one of the {@link EventCategory} values. */
const isEventCategory = (value: string): value is EventCategory => Object.hasOwn(EventCategory, value);
