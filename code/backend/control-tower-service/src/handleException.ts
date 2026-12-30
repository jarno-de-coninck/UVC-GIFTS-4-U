/**
 * Handles every problem event: stock.out_of_stock, print.delayed, print.failed, shipment.delayed and shipment.failed.
 *
 * @module handleException
 */
import { z } from 'zod';
import { exceptionEventSchema, type EventEnvelope } from './events.js';
import { prisma } from './lib/prisma.js';
import { findKnownOrder } from './lib/orders.js';
import { queueB2bAlert } from './lib/b2bAlerts.js';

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

/** The partners that can be responsible for a problem in the supply chain (US-CT-10), in the order the Insights page shows them (US-CT-36). */
export const RESPONSIBLE_PARTNERS: readonly EventEnvelope['producer'][] = ['WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT'];

/**
 * The new expected delivery date to the customer of a delay, or null when the event doesn't give one.
 * PRINTZ reports when printing is ready, so the DHL transit time is added.
 * DHL's revised_date is only the delivery date on the leg to the customer: on the other legs it is when
 * the parcel reaches PRINTZ or the Warehouse, which would look like an early delivery to the customer.
 *
 * @param event - The received problem event.
 * @param revisedDate - The revised_date of its ExceptionInfo, if any.
 */
function revisedDeliveryDate(event: EventEnvelope, revisedDate?: string): Date | null {
  if (!revisedDate) return null;
  if (event.event_type === 'print.delayed') return new Date(Date.parse(revisedDate) + DHL_TRANSIT_DAYS * DAY_IN_MS);
  return event.data.leg === 'PRINTZ_TO_CUSTOMER' ? new Date(revisedDate) : null;
}

/**
 * Saves the exception of a problem event on its order, open until someone resolves it.
 * The order status does not change (products/api-message-design.md).
 * A delay also saves its revised delivery date to the customer, see {@link revisedDeliveryDate},
 * and an out-of-stock issue the SKU that is short (US-CT-19 AC2).
 * Every issue also gets an unread notification for the employee (US-CT-27 AC1).
 * An issue on a B2B order is also emailed, with the returns of the order, see {@link queueB2bAlert} (US-CT-26).
 * The partner that reports the problem is the one that has to solve it (US-CT-10). Any other sender, such as the
 * webshop, is not a partner in the supply chain: then the exception gets no partner and a warning is logged.
 * An event about an order the Control Tower doesn't know only logs a warning, see {@link findKnownOrder}.
 *
 * @param event - The received problem event.
 * @throws {ZodError} When the data has no valid ExceptionInfo. Nothing is saved then.
 */
export async function handleException(event: EventEnvelope): Promise<void> {
  const { exception, sku } = exceptionEventSchema.parse(event.data);
  const order = await findKnownOrder(event);
  if (!order) return;
  const isResponsiblePartner = RESPONSIBLE_PARTNERS.includes(event.producer);
  if (!isResponsiblePartner) {
    console.warn(`Issue of event ${event.event_id} from ${event.producer} has no known responsible partner`);
  }
  await prisma.orderException.upsert({
    where: { eventId: event.event_id },
    // Already saved by an earlier try that failed before the event log: the retry leaves it as it is
    update: {},
    create: {
      ...(isResponsiblePartner && { responsiblePartner: { connect: { name: event.producer } } }),
      eventId: event.event_id,
      exceptionType: exception.exception_type,
      reason: exception.reason,
      revisedDeliveryDate: revisedDeliveryDate(event, exception.revised_date),
      sku,
      createdAt: new Date(event.occurred_at),
      order: { connect: { orderId: event.correlation_id } },
      // Saved together with the issue, so there is never an issue without its notification
      notification: { create: { message: exception.reason, order: { connect: { orderId: event.correlation_id } } } },
    },
  });
  // After saving, so no email goes out for an issue that wasn't saved. One problem (type and reason) is one email
  if (order.customerType === 'B2B') {
    // With the partner, as every issue mentions who has to solve it (FR005)
    const partner = isResponsiblePartner ? event.producer : 'unknown partner';
    queueB2bAlert(`${exception.exception_type} (${partner}): ${exception.reason}`, order);
  }
}
