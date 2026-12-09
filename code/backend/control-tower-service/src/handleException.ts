/**
 * Handles every problem event: stock.out_of_stock, print.delayed, print.failed, shipment.delayed and shipment.failed.
 *
 * @module handleException
 */
import { exceptionEventSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Saves the exception of a problem event on its order, open until someone resolves it.
 * The order status does not change (products/api-message-design.md).
 * An event about an order the Control Tower doesn't know only logs a warning, as in setStatus.
 *
 * @param event - The received problem event.
 * @throws {ZodError} When the data has no valid ExceptionInfo. Nothing is saved then.
 */
export async function handleException(event: EventEnvelope): Promise<void> {
  const { exception } = exceptionEventSchema.parse(event.data);
  if (!(await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } }))) {
    console.warn(`Unknown order ${event.correlation_id}: ${event.event_type} not registered as an exception`);
    return;
  }
  await prisma.orderException.create({
    data: {
      eventId: event.event_id,
      exceptionType: exception.exception_type,
      reason: exception.reason,
      createdAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}
