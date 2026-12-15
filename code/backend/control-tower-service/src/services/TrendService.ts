/**
 * Trends over time for the Insights page (US-CT-34), counted from the event log.
 *
 * @module services/TrendService
 */
import { prisma } from '../lib/prisma.js';
import { DAY_IN_MS, WEEK_IN_MS, localDay, weekStart, weeksOf } from '../lib/period.js';
import { stockLevelChangedSchema } from '../events.js';
import type { Period, StockTrend } from '../types/index.js';

/** A date as `YYYY-MM-DD`. */
const isoDate = (day: Date) => day.toISOString().slice(0, 10);

/** The moment after the last week of the period, with a day extra because Amsterdam is 1 or 2 hours ahead of UTC. */
const afterPeriod = (period: Period) => new Date(weekStart(period.to).getTime() + WEEK_IN_MS + DAY_IN_MS);

/**
 * The stock level of an SKU at the end of a week: the last `stock.level_changed` of that SKU up to that week,
 * also from before the period, so a week without a change keeps the level before it.
 *
 * @returns A function that gives the level of a week, or null before the first known level of the SKU.
 */
async function stockLevelAtEndOf(period: Period, sku: string): Promise<(week: Date) => number | null> {
  const events = await prisma.orderEvent.findMany({
    where: { eventType: 'stock.level_changed', occurredAt: { lt: afterPeriod(period) } },
    // Oldest first, so the last level of a week wins, also when an older event was handled later
    orderBy: { occurredAt: 'asc' },
    select: { occurredAt: true, payload: true },
  });
  const levels = events.flatMap(({ occurredAt, payload }) => {
    const level = stockLevelChangedSchema.safeParse(payload).data;
    return level?.sku === sku ? [{ week: weekStart(localDay(occurredAt)), stock: level.quantity_available }] : [];
  });
  return (week) => levels.filter((level) => level.week <= week).at(-1)?.stock ?? null;
}

/** Counts the logged events per week. */
export class TrendService {
  /**
   * The number of orders in every week of the period, also the weeks without orders,
   * and for `sku` its stock level at the end of every week (US-CT-34 AC2).
   *
   * The order date is when the webshop received the order: the `occurred_at` of its logged `order.received`,
   * in Amsterdam time, so an order at Monday 00:30 there counts in the new week.
   *
   * @param period - The first and last day; whole weeks are counted.
   * @param sku - The SKU to add the stock level of; without it, the weeks have no `stock_level`.
   */
  async listTrends(period: Period, sku?: string): Promise<StockTrend[]> {
    const orders = await prisma.orderEvent.findMany({
      where: {
        eventType: 'order.received',
        // A day extra on both sides, because Amsterdam is 1 or 2 hours ahead of UTC; the weeks below filter exactly
        occurredAt: { gte: new Date(weekStart(period.from).getTime() - DAY_IN_MS), lt: afterPeriod(period) },
      },
      select: { occurredAt: true },
    });
    const stockLevel = sku ? await stockLevelAtEndOf(period, sku) : undefined;

    const perWeek = new Map<string, number>();
    for (const { occurredAt } of orders) {
      const week = isoDate(weekStart(localDay(occurredAt)));
      perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
    }
    return weeksOf(period).map((week) => ({
      week_start_date: isoDate(week),
      order_count: perWeek.get(isoDate(week)) ?? 0,
      ...(stockLevel && { stock_level: stockLevel(week) }),
    }));
  }
}
