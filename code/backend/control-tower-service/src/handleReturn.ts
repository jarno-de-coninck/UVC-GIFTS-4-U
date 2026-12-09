/**
 * Handles the return events: return.requested and return.resolved from the webshop,
 * return.received from the Warehouse (products/requirements.md, FR007).
 *
 * @module handleReturn
 */
import { returnRequestedSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Saves a new return on its order, with step REQUESTED and the reason of the customer.
 *
 * @param event - The received return.requested event.
 * @throws {ZodError} When the data has no valid return_id or reason. Nothing is saved then.
 */
export async function handleReturnRequested(event: EventEnvelope): Promise<void> {
  const { return_id, reason } = returnRequestedSchema.parse(event.data);
  await prisma.orderReturn.create({
    data: {
      returnId: return_id,
      step: 'REQUESTED',
      reason,
      requestedAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}
