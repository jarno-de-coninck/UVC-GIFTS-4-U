/**
 * The delays and errors per company of the Insights page (US-CT-36), counted from the event log when they are asked for.
 *
 * @module services/PartnerPerformanceService
 */
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { DAY_IN_MS, localDay } from '../lib/period.js';
import { NotFoundError } from '../lib/errors.js';
import { exceptionEventSchema } from '../events.js';
import { RESPONSIBLE_PARTNERS } from '../handleException.js';
import type { PartnerPerformance, PartnerProblem, Period } from '../types/index.js';

/** The events that report a delay (products/api-message-design.md). */
const DELAY_EVENTS = ['print.delayed', 'shipment.delayed', 'restock.delayed'];

/** The events that report any other problem. With the delays these are all events with an ExceptionInfo. */
const ERROR_EVENTS = ['stock.out_of_stock', 'print.failed', 'shipment.failed'];

/**
 * The data of such an event, with the id of what a shipment is about: the restock order on the way from Hong Kong (ShipmentBase).
 * The handlers don't check that id, nor the SKU of a restock.delayed, so a wrong value counts as none: one bad event must not break the list.
 */
const problemSchema = exceptionEventSchema.extend({
  sku: z.string().min(1).optional().catch(undefined),
  reference_id: z.string().optional().catch(undefined),
});

/**
 * The delays and errors reported on a day of the period, newest first.
 * From the event log, not from ORDER_EXCEPTION: that only has the problems of customer orders, not those of a restock.
 */
async function problemEvents({ from, to }: Period) {
  const events = await prisma.orderEvent.findMany({
    where: {
      eventType: { in: [...DELAY_EVENTS, ...ERROR_EVENTS] },
      // A day wider on both sides, because a day in Amsterdam doesn't start at 00:00 UTC; the filter below is exact
      occurredAt: { gte: new Date(from.getTime() - DAY_IN_MS), lt: new Date(to.getTime() + 2 * DAY_IN_MS) },
    },
    // The id decides between two problems at the same moment, so their order never changes between loads
    orderBy: [{ occurredAt: 'desc' }, { eventId: 'asc' }],
    include: { partner: { select: { name: true } }, order: { select: { orderId: true, orderNumber: true } } },
  });
  return events.filter(({ occurredAt }) => localDay(occurredAt) >= from && localDay(occurredAt) <= to);
}

/** Counts the problems per company. */
export class PartnerPerformanceService {
  /**
   * The number of delays and errors every company reported in the period, also when that is 0 (US-CT-36 AC2).
   * A problem counts for the company that reported it, as that is the one that has to solve it (US-CT-10).
   *
   * @param period - The first and last day to count (US-CT-36 AC1).
   */
  async listPerformance(period: Period): Promise<PartnerPerformance[]> {
    const events = await problemEvents(period);
    return RESPONSIBLE_PARTNERS.map((partner) => {
      const own = events.filter((event) => event.partner.name === partner);
      const delays = own.filter((event) => DELAY_EVENTS.includes(event.eventType)).length;
      return { partner, delays, errors: own.length - delays };
    });
  }

  /**
   * The delays and errors behind the numbers of one company, newest first (US-CT-36 AC4).
   *
   * @param partner - The company, for example `DHL`.
   * @param period - The first and last day to list.
   * @throws {NotFoundError} When it is not one of the companies of {@link listPerformance}.
   */
  async listProblems(partner: string, period: Period): Promise<PartnerProblem[]> {
    if (!RESPONSIBLE_PARTNERS.some((name) => name === partner)) throw new NotFoundError(`Company ${partner} not found.`);
    const own = (await problemEvents(period)).filter((event) => event.partner.name === partner);
    const restocks = await prisma.restockOrder.findMany({ select: { restockOrderId: true, sku: true } });
    const restockSkus = new Map(restocks.map(({ restockOrderId, sku }) => [restockOrderId, sku]));
    return own.map(({ eventId, eventType, occurredAt, order, payload }) => {
      // Never throws: the handlers checked the exception before the event was logged
      const { exception, sku, reference_id } = problemSchema.parse(payload);
      return {
        event_id: eventId,
        kind: DELAY_EVENTS.includes(eventType) ? 'DELAY' : 'ERROR',
        exception_type: exception.exception_type,
        reason: exception.reason,
        occurred_at: occurredAt.toISOString(),
        order_id: order?.orderId ?? null,
        order_number: order?.orderNumber ?? null,
        // DHL doesn't know the SKU of a restock it transports, the restock order does
        sku: sku ?? restockSkus.get(reference_id ?? '') ?? null,
      };
    });
  }
}
