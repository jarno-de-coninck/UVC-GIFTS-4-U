/**
 * Handles every problem event: stock.out_of_stock, print.delayed, print.failed, shipment.delayed and shipment.failed.
 *
 * @module handleException
 */
import { z } from 'zod';
import { exceptionEventSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * DHL_TRANSIT_DAYS: whole days DHL needs from PRINTZ to the customer (US-CT-17), 2 when not set.
 * Checked when the service starts, so a typo stops it instead of losing every PRINTZ delay.
 */
export const transitDaysSchema = z
  .string()
  .regex(/^\d+$/, 'DHL_TRANSIT_DAYS must be a whole number of days')
  .transform(Number)
  .default(2);
const DHL_TRANSIT_DAYS = transitDaysSchema.parse(process.env.DHL_TRANSIT_DAYS);
const DAY_IN_MS = 24 * 60 * 60 * 1000;

/**
 * Saves the exception of a problem event on its order, open until someone resolves it.
 * The order status does not change (products/api-message-design.md).
 * A delay also saves its revised delivery date: the revised_date of DHL, or the new ready date of PRINTZ plus the DHL transit time.
 * An event about an order the Control Tower doesn't know only logs a warning, as in setStatus.
 *
 * @param event - The received problem event.
 * @throws {ZodError} When the data has no valid ExceptionInfo. Nothing is saved then.
 */
export async function handleException(event: EventEnvelope): Promise<void> {
  const { exception } = exceptionEventSchema.parse(event.data);
  // PRINTZ reports when printing is ready; the customer gets it after DHL's transit time
  const transit = event.event_type === 'print.delayed' ? DHL_TRANSIT_DAYS * DAY_IN_MS : 0;
  if (!(await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } }))) {
    console.warn(`Unknown order ${event.correlation_id}: ${event.event_type} not registered as an exception`);
    return;
  }
  await prisma.orderException.create({
    data: {
      eventId: event.event_id,
      exceptionType: exception.exception_type,
      reason: exception.reason,
      revisedDeliveryDate: exception.revised_date ? new Date(Date.parse(exception.revised_date) + transit) : null,
      createdAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
    },
  });
}
