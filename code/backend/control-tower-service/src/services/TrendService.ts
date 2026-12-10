/**
 * Trends over time for the Insights page (US-CT-34), counted from the event log.
 *
 * @module services/TrendService
 */
import { prisma } from '../lib/prisma.js';
import { WEEK_IN_MS, weekStart, weeksOf } from '../lib/period.js';
import type { Period, StockTrend } from '../types/index.js';

/** Counts the logged events per week. */
export class TrendService {
  /**
   * The number of orders in every week of the period, also the weeks without orders.
   *
   * The order date is when the webshop received the order: the `occurred_at` of its logged `order.received`.
   *
   * @param period - The first and last day; whole weeks are counted.
   */
  async listTrends(period: Period): Promise<StockTrend[]> {
    const weeks = weeksOf(period);
    const orders = await prisma.orderEvent.findMany({
      where: {
        eventType: 'order.received',
        occurredAt: { gte: weekStart(period.from), lt: new Date(weekStart(period.to).getTime() + WEEK_IN_MS) },
      },
      select: { occurredAt: true },
    });
    return weeks.map((week) => ({
      week_start_date: week.toISOString().slice(0, 10),
      order_count: orders.filter(({ occurredAt }) => weekStart(occurredAt).getTime() === week.getTime()).length,
    }));
  }
}
