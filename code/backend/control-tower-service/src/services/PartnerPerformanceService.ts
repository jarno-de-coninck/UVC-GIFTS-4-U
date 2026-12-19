/**
 * The delays and errors per company of the Insights page (US-CT-36), counted from the event log when they are asked for.
 *
 * @module services/PartnerPerformanceService
 */
import { prisma } from '../lib/prisma.js';
import { DAY_IN_MS, localDay } from '../lib/period.js';
import { RESPONSIBLE_PARTNERS } from '../handleException.js';
import type { PartnerPerformance, Period } from '../types/index.js';

/** The events that report a delay (products/api-message-design.md). */
const DELAY_EVENTS = ['print.delayed', 'shipment.delayed', 'restock.delayed'];

/** The events that report any other problem. With the delays these are all events with an ExceptionInfo. */
const ERROR_EVENTS = ['stock.out_of_stock', 'print.failed', 'shipment.failed'];

/**
 * The delays and errors reported on a day of the period.
 * From the event log, not from ORDER_EXCEPTION: that only has the problems of customer orders, not those of a restock.
 */
async function problemEvents({ from, to }: Period) {
  const events = await prisma.orderEvent.findMany({
    where: {
      eventType: { in: [...DELAY_EVENTS, ...ERROR_EVENTS] },
      // A day wider on both sides, because a day in Amsterdam doesn't start at 00:00 UTC; the filter below is exact
      occurredAt: { gte: new Date(from.getTime() - DAY_IN_MS), lt: new Date(to.getTime() + 2 * DAY_IN_MS) },
    },
    select: { eventType: true, occurredAt: true, partner: { select: { name: true } } },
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
}
