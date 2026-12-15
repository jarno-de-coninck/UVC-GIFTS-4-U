/**
 * The KPI overview of the Insights page (US-CT-35), calculated from the event log when it is asked for.
 *
 * @module services/KpiService
 */
import { prisma } from '../lib/prisma.js';
import { DAY_IN_MS, localDay } from '../lib/period.js';
import { shipmentSchema } from '../events.js';
import { openOrders } from './OrderService.js';
import type { Kpi, KpiStatus, Period } from '../types/index.js';

/** The limits of a KPI's colours: `ok` is the last green value, `warning` the last orange one. */
interface Thresholds {
  ok: number;
  warning: number;
}

/** On-time delivery is green from 95% and orange from 85%, red below that. A team choice: the client set no limit. */
const ON_TIME_THRESHOLDS: Thresholds = { ok: 95, warning: 85 };

/** Open exceptions are green up to 4 and orange up to 9, red from 10. A team choice: the client set no limit. */
const OPEN_EXCEPTIONS_THRESHOLDS: Thresholds = { ok: 4, warning: 9 };

/** Rounds to one decimal, e.g. 66.666… to 66.7. */
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** The status of a KPI where higher is better. */
const higherIsBetter = (value: number, { ok, warning }: Thresholds): KpiStatus =>
  value >= ok ? 'OK' : value >= warning ? 'WARNING' : 'CRITICAL';

/** The status of a KPI where lower is better. */
const lowerIsBetter = (value: number, { ok, warning }: Thresholds): KpiStatus =>
  value <= ok ? 'OK' : value <= warning ? 'WARNING' : 'CRITICAL';

/**
 * The exceptions that are not resolved on the orders the overview shows, now (US-CT-35 AC2).
 * The follow-up status, not resolved_at: PATCH /exceptions changes the follow-up status, as in the overview.
 */
const countOpenExceptions = () =>
  prisma.orderException.count({ where: { followUpStatus: { not: 'RESOLVED' }, order: openOrders } });

/**
 * The orders delivered to the customer on a day of the period, with when and what was promised.
 * An order delivered twice, such as after a re-delivery, counts once: on its first delivery.
 */
async function deliveredOrders({ from, to }: Period): Promise<{ deliveredAt: Date; promisedDeliveryDate: Date }[]> {
  const events = await prisma.orderEvent.findMany({
    // Up to the end of the last day; earlier deliveries too, to know which delivery of an order was the first
    where: { eventType: 'shipment.delivered', orderId: { not: null }, occurredAt: { lt: new Date(to.getTime() + DAY_IN_MS) } },
    orderBy: { occurredAt: 'asc' },
    select: { occurredAt: true, payload: true, order: { select: { orderId: true, promisedDeliveryDate: true } } },
  });
  const firstDeliveries = new Map<string, { deliveredAt: Date; promisedDeliveryDate: Date }>();
  for (const { occurredAt, payload, order } of events) {
    // The blanks going to PRINTZ are delivered too: only the parcel to the customer counts
    if (!order || shipmentSchema.safeParse(payload).data?.leg !== 'PRINTZ_TO_CUSTOMER') continue;
    if (!firstDeliveries.has(order.orderId)) {
      firstDeliveries.set(order.orderId, { deliveredAt: occurredAt, promisedDeliveryDate: order.promisedDeliveryDate });
    }
  }
  return [...firstDeliveries.values()].filter(({ deliveredAt }) => localDay(deliveredAt) >= from && localDay(deliveredAt) <= to);
}

/** Calculates the KPIs from the event log. */
export class KpiService {
  /**
   * The KPIs of the period (US-CT-35). A KPI without data has value and status null.
   * The open exceptions are counted now, whatever the period.
   *
   * @param period - The first and last day the KPIs are about.
   */
  async listKpis(period: Period): Promise<Kpi[]> {
    const [delivered, openExceptions] = await Promise.all([deliveredOrders(period), countOpenExceptions()]);
    const onTime = delivered.filter(({ deliveredAt, promisedDeliveryDate }) => deliveredAt <= promisedDeliveryDate).length;
    const onTimePercentage = delivered.length ? oneDecimal((onTime / delivered.length) * 100) : null;
    return [
      {
        name: 'ON_TIME_PERCENTAGE',
        value: onTimePercentage,
        status: onTimePercentage === null ? null : higherIsBetter(onTimePercentage, ON_TIME_THRESHOLDS),
      },
      { name: 'OPEN_EXCEPTIONS', value: openExceptions, status: lowerIsBetter(openExceptions, OPEN_EXCEPTIONS_THRESHOLDS) },
    ];
  }
}
