/**
 * The lead time check (US-CT-29): alerts the employee to orders that take much longer than promised.
 *
 * @module leadTime
 */
import { prisma } from './lib/prisma.js';
import { notifyOrdersChanged } from './lib/live.js';

/** How often the lead times are checked: every hour (US-CT-29 AC2). */
const LEAD_TIME_INTERVAL_MS = 60 * 60 * 1000;

/** Pause before the first check: the events that waited in RabbitMQ during a restart are handled first, e.g. a delivery. */
const FIRST_CHECK_MS = 60 * 1000;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** An order is late enough for an alert above this part of its promised lead time: 20% longer (FR028). */
const MAX_LEAD_TIME = 1.2;

/** A duration in days with one decimal, for example "7.5 days". */
const inDays = (ms: number): string => `${(ms / DAY_IN_MS).toFixed(1)} days`;

/**
 * Creates an alert notification for every open order that takes more than 20% longer than its promised lead time.
 * The lead time runs from the moment the customer placed the order. An order that already has an alert gets no second one.
 *
 * @param now - The moment to check; a test gives its own.
 */
export async function checkLeadTimes(now = new Date()): Promise<void> {
  const orders = await prisma.trackedOrder.findMany({
    // A notification without an issue is a lead time alert
    where: { currentStatus: { not: 'DELIVERED' }, notifications: { none: { exceptionId: null } } },
    select: { orderId: true, placedAt: true, promisedDeliveryDate: true },
  });
  const alerts = orders.flatMap(({ orderId, placedAt, promisedDeliveryDate }) => {
    const promised = promisedDeliveryDate.getTime() - placedAt.getTime();
    const current = now.getTime() - placedAt.getTime();
    if (current <= MAX_LEAD_TIME * promised) return [];
    return { orderId, message: `Lead time ${inDays(current)}, promised ${inDays(promised)}`, sentAt: now };
  });
  if (alerts.length === 0) return;
  await prisma.notification.createMany({ data: alerts });
  // So every open page shows the new number of unread notifications
  notifyOrdersChanged();
}

/**
 * Runs {@link checkLeadTimes} after {@link FIRST_CHECK_MS}, so a restart hardly delays an alert, and every {@link LEAD_TIME_INTERVAL_MS}.
 * A check that fails is logged, and tried again on the next one.
 *
 * @returns A function that stops the checks.
 */
export function startLeadTimeChecks(): () => void {
  const check = () => void checkLeadTimes().catch((error) => console.error('Could not check the lead times, trying again in an hour:', error));
  const first = setTimeout(check, FIRST_CHECK_MS);
  const timer = setInterval(check, LEAD_TIME_INTERVAL_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
