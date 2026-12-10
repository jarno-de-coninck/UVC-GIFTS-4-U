/**
 * Handles the return events: return.requested and return.resolved from the webshop,
 * return.received from the Warehouse (products/requirements.md, FR007).
 *
 * @module handleReturn
 */
import { returnRequestedSchema, returnResolvedSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Whether the event log already has a return.resolved for this return of the order.
 * Events can be handled out of order, so the assessment can be logged before the request is saved.
 */
async function isAlreadyResolved(orderId: string, returnId: string): Promise<boolean> {
  const resolved = await prisma.orderEvent.findMany({ where: { orderId, eventType: 'return.resolved' } });
  return resolved.some((event) => returnResolvedSchema.safeParse(event.payload).data?.return_id === returnId);
}

/**
 * Saves a new return on its order, with the reason of the customer and step REQUESTED,
 * or ASSESSED when its return.resolved was already handled.
 * A return that is already saved stays as it is, so a redelivered or late request changes nothing.
 * A return about an order the Control Tower doesn't know only logs a warning, as in handleException.
 *
 * @param event - The received return.requested event.
 * @throws {ZodError} When the data has no valid return_id or reason. Nothing is saved then.
 */
export async function handleReturnRequested(event: EventEnvelope): Promise<void> {
  const { return_id, reason } = returnRequestedSchema.parse(event.data);
  if (!(await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } }))) {
    console.warn(`Unknown order ${event.correlation_id}: ${event.event_type} not registered as a return`);
    return;
  }
  await prisma.orderReturn.upsert({
    where: { returnId: return_id },
    // Already saved: messages can arrive twice or late (products/api-message-design.md, Reliability), so the step never moves back
    update: {},
    create: {
      returnId: return_id,
      step: (await isAlreadyResolved(event.correlation_id, return_id)) ? 'ASSESSED' : 'REQUESTED',
      reason,
      requestedAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}

/**
 * Changes the step of a return to ASSESSED: the webshop sends return.resolved once it has assessed the return.
 * A return the Control Tower doesn't know on this order only logs a warning: handleReturnRequested
 * picks the assessment up from the event log when the request arrives later.
 *
 * @param event - The received return.resolved event.
 * @throws {ZodError} When the data has no valid return_id. Nothing is saved then.
 */
export async function handleReturnResolved(event: EventEnvelope): Promise<void> {
  const { return_id } = returnResolvedSchema.parse(event.data);
  // The order too, so an event about one order can never change the return of another
  const ofThisOrder = { returnId: return_id, orderId: event.correlation_id };
  if (!(await prisma.orderReturn.findFirst({ where: ofThisOrder }))) {
    console.warn(`Unknown return ${return_id} on order ${event.correlation_id}: ${event.event_type} not registered yet`);
    return;
  }
  // Only from REQUESTED: a repeated or late event must not move a received return back
  await prisma.orderReturn.updateMany({ where: { ...ofThisOrder, step: 'REQUESTED' }, data: { step: 'ASSESSED' } });
}
