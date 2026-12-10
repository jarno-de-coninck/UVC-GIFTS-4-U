/**
 * Handles the return events: return.requested and return.resolved from the webshop,
 * return.received from the Warehouse (products/requirements.md, FR007).
 *
 * @module handleReturn
 */
import { returnRequestedSchema, returnResolvedSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Saves a new return on its order, with step REQUESTED and the reason of the customer.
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
      step: 'REQUESTED',
      reason,
      requestedAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}

/**
 * Changes the step of a return to ASSESSED: the webshop sends return.resolved once it has assessed the return.
 * A return the Control Tower doesn't know only logs a warning, because without its return.requested there is no reason to save.
 *
 * @param event - The received return.resolved event.
 * @throws {ZodError} When the data has no valid return_id. Nothing is saved then.
 */
export async function handleReturnResolved(event: EventEnvelope): Promise<void> {
  const { return_id } = returnResolvedSchema.parse(event.data);
  if (!(await prisma.orderReturn.findUnique({ where: { returnId: return_id } }))) {
    console.warn(`Unknown return ${return_id}: ${event.event_type} not registered`);
    return;
  }
  // Only from REQUESTED: a repeated or late event must not move a received return back
  await prisma.orderReturn.updateMany({ where: { returnId: return_id, step: 'REQUESTED' }, data: { step: 'ASSESSED' } });
}
