/**
 * Trends over time for the Insights page (US-CT-34), counted from the event log.
 *
 * @module services/TrendService
 */
import { prisma } from '../lib/prisma.js';
import { DAY_IN_MS, WEEK_IN_MS, localDay, weekStart, weeksOf } from '../lib/period.js';
import type { Period, StockTrend } from '../types/index.js';

/** A date as `YYYY-MM-DD`. */
const isoDate = (day: Date) => day.toISOString().slice(0, 10);

/** Counts the logged events per week. */
export class TrendService {
  /**
   * The number of orders in every week of the period, also the weeks without orders.
   *
   * The order date is when the webshop received the order: the `occurred_at` of its logged `order.received`,
   * in Amsterdam time, so an order at Monday 00:30 there counts in the new week.
   *
   * @param period - The first and last day; whole weeks are counted.
   */
  async listTrends(period: Period): Promise<StockTrend[]> {
    const orders = await prisma.orderEvent.findMany({
      where: {
        eventType: 'order.received',
        // A day extra on both sides, because Amsterdam is 1 or 2 hours ahead of UTC; the weeks below filter exactly
        occurredAt: {
          gte: new Date(weekStart(period.from).getTime() - DAY_IN_MS),
          lt: new Date(weekStart(period.to).getTime() + WEEK_IN_MS + DAY_IN_MS),
        },
      },
      select: { occurredAt: true },
    });

    const perWeek = new Map<string, number>();
    for (const { occurredAt } of orders) {
      const week = isoDate(weekStart(localDay(occurredAt)));
      perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
    }
    return weeksOf(period).map((week) => ({
      week_start_date: isoDate(week),
      order_count: perWeek.get(isoDate(week)) ?? 0,
    }));
  }
}
