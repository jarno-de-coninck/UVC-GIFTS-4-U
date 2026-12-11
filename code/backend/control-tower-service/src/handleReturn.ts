/**
 * Handles the return events: return.requested and return.resolved from the webshop,
 * return.received from the Warehouse (products/requirements.md, FR007).
 *
 * @module handleReturn
 */
import { returnReceivedSchema, returnRequestedSchema, returnResolvedSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';
import type { ReturnResolution, ReturnStep } from './generated/prisma/enums.js';

/**
 * Where a new return starts: the furthest step and the agreed outcome the event log already has for this return of the order.
 * Events can be handled out of order, so the assessment or the arrival can be logged before the request is saved.
 */
async function progressInEventLog(orderId: string, returnId: string): Promise<{ step: ReturnStep; outcome: ReturnResolution | null }> {
  const logged = await prisma.orderEvent.findMany({
    where: { orderId, eventType: { in: ['return.resolved', 'return.received'] } },
    // Newest first, so the latest decision of the webshop gives the outcome
    orderBy: { occurredAt: 'desc' },
  });
  const ofThisReturn = (event: (typeof logged)[number]) => {
    const schema = event.eventType === 'return.received' ? returnReceivedSchema : returnResolvedSchema;
    return schema.safeParse(event.payload).data?.return_id === returnId;
  };
  const received = logged.some((event) => event.eventType === 'return.received' && ofThisReturn(event));
  const resolved = logged.find((event) => event.eventType === 'return.resolved' && ofThisReturn(event));
  const outcome = resolved ? returnResolvedSchema.parse(resolved.payload).resolution : null;
  if (received) return { step: 'RECEIVED', outcome };
  return { step: resolved ? 'ASSESSED' : 'REQUESTED', outcome };
}

/**
 * Whether the event log has a return.resolved of this return that happened after `occurredAt`.
 * Then the webshop changed its decision later, and the older decision must not overwrite it.
 */
async function hasNewerResolution(orderId: string, returnId: string, occurredAt: Date): Promise<boolean> {
  const newer = await prisma.orderEvent.findMany({
    where: { orderId, eventType: 'return.resolved', occurredAt: { gt: occurredAt } },
  });
  return newer.some((event) => returnResolvedSchema.safeParse(event.payload).data?.return_id === returnId);
}

/**
 * Saves a new return on its order, with the reason of the customer and step REQUESTED,
 * or the further step and the outcome of a return.resolved or return.received that was already handled.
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
      ...(await progressInEventLog(event.correlation_id, return_id)),
      reason,
      requestedAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}

/**
 * Saves the agreed outcome of a return and changes its step to ASSESSED: the webshop sends return.resolved
 * once it has assessed the return. The outcome is saved at any step: the product doesn't have to be back (US-CT-11 AC4).
 * A late, older decision never overwrites a newer one, see {@link hasNewerResolution}.
 * A return the Control Tower doesn't know on this order only logs a warning: handleReturnRequested
 * picks the assessment up from the event log when the request arrives later.
 *
 * @param event - The received return.resolved event.
 * @throws {ZodError} When the data has no valid return_id or resolution. Nothing is saved then.
 */
export async function handleReturnResolved(event: EventEnvelope): Promise<void> {
  const { return_id, resolution } = returnResolvedSchema.parse(event.data);
  // The order too, so an event about one order can never change the return of another
  const ofThisOrder = { returnId: return_id, orderId: event.correlation_id };
  if (!(await prisma.orderReturn.findFirst({ where: ofThisOrder }))) {
    console.warn(`Unknown return ${return_id} on order ${event.correlation_id}: ${event.event_type} not registered yet`);
    return;
  }
  if (!(await hasNewerResolution(event.correlation_id, return_id, new Date(event.occurred_at)))) {
    await prisma.orderReturn.updateMany({ where: ofThisOrder, data: { outcome: resolution } });
  }
  // Only from REQUESTED: a repeated or late event must not move a received return back
  await prisma.orderReturn.updateMany({ where: { ...ofThisOrder, step: 'REQUESTED' }, data: { step: 'ASSESSED' } });
}

/**
 * Changes the step of a return to RECEIVED: the Warehouse sends return.received when the returned product is back.
 * RECEIVED is the last step, so it is set from any step; the product can arrive before the webshop assessed the return.
 * A return the Control Tower doesn't know on this order only logs a warning: handleReturnRequested
 * picks the arrival up from the event log when the request arrives later.
 *
 * @param event - The received return.received event.
 * @throws {ZodError} When the data has no valid return_id. Nothing is saved then.
 */
export async function handleReturnReceived(event: EventEnvelope): Promise<void> {
  const { return_id } = returnReceivedSchema.parse(event.data);
  // The order too, so an event about one order can never change the return of another
  const { count } = await prisma.orderReturn.updateMany({
    where: { returnId: return_id, orderId: event.correlation_id },
    data: { step: 'RECEIVED' },
  });
  if (count === 0) {
    console.warn(`Unknown return ${return_id} on order ${event.correlation_id}: ${event.event_type} not registered yet`);
  }
}
