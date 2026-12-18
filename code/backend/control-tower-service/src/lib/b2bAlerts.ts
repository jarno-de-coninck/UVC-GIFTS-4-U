/**
 * The email about issues on B2B orders (US-CT-26). B2B orders are priority orders, so every issue on one is
 * emailed to B2B_EMAIL_TO within 1 minute. The orders of one problem that arrive close together, like one
 * machine breakdown for many orders, are collected and sent as one email, with the urgency and the follow-up
 * complaints of every order.
 *
 * @module lib/b2bAlerts
 */
import { sendEmail } from './mailer.js';
import { prisma } from './prisma.js';
import type { OrderReturn, TrackedOrder } from '../generated/prisma/client.js';

/** A return of the order: a follow-up complaint of the same customer, listed under the order (US-CT-26 AC4). */
export type FollowUp = Pick<OrderReturn, 'step' | 'reason' | 'outcome'>;

/** A B2B order that waits to be emailed. Its returns are read when the email is sent, so they are the newest. */
export type WaitingOrder = Pick<TrackedOrder, 'orderId' | 'orderNumber' | 'promisedDeliveryDate'>;

/** How long the orders of one problem are collected before the email goes out: well within the 1 minute of the AC. */
export const COLLECT_MS = 30_000;

/** One day in milliseconds, for the days left until a promised delivery date. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Per problem, the orders that wait to be emailed, by order number. */
const waiting = new Map<string, Map<string, WaitingOrder>>();

/**
 * How urgent an order is (US-CT-26 AC3): the days left until its promised delivery date, rounded up,
 * or "Urgent" when that is 1 day or less, also when the date has already passed.
 *
 * @param promisedDeliveryDate - When the order was promised to the customer.
 * @param now - The moment the email is sent.
 */
export function urgency(promisedDeliveryDate: Date, now: Date): string {
  const daysLeft = Math.ceil((promisedDeliveryDate.getTime() - now.getTime()) / DAY_MS);
  return daysLeft <= 1 ? 'Urgent' : `${daysLeft} days left`;
}

/**
 * The line of one follow-up complaint, indented under its order (US-CT-26 AC4),
 * for example "  Follow-up: return assessed (WRONG_PRINT), outcome REPRINT". The outcome only once the webshop agreed one.
 *
 * @param followUp - A return of the order.
 */
export function followUpLine({ step, reason, outcome }: FollowUp): string {
  return `  Follow-up: return ${step.toLowerCase()} (${reason})${outcome ? `, outcome ${outcome}` : ''}`;
}

/**
 * Queues a B2B order for the email about `problem`. The first order of a problem starts its 30 seconds;
 * the orders that follow within them go in the same email.
 *
 * @param problem - What went wrong, for example "MACHINE_BREAKDOWN: Printer 2 broke down". The same text is the same email.
 * @param order - The B2B order the issue is on, with its promised delivery date for its urgency in the email.
 */
export function queueB2bAlert(problem: string, order: WaitingOrder): void {
  const orders = waiting.get(problem);
  if (orders) {
    // Keyed by order number: one order hit twice by the same problem, like a delayed reprint, is listed once
    orders.set(order.orderNumber, order);
    return;
  }
  waiting.set(problem, new Map([[order.orderNumber, order]]));
  // unref: a waiting email never keeps the process, or a test run, open
  setTimeout(() => void sendB2bAlert(problem), COLLECT_MS).unref();
}

/**
 * Emails the collected orders of `problem` to B2B_EMAIL_TO, most urgent first, each with its urgency at the moment of sending
 * and its follow-up complaints under it. The returns are read now, not when the issue came in, so a return requested
 * during the 30 seconds of collecting is in the email too.
 * Exported, so tests don't have to wait 30 seconds.
 * A failed send is only logged: the issues are already saved, and a mail server that is down must not stop the events.
 *
 * @param problem - The problem as it was queued.
 */
export async function sendB2bAlert(problem: string): Promise<void> {
  const orders = waiting.get(problem);
  waiting.delete(problem);
  if (!orders) return;
  try {
    // One query for every order of the email, oldest first, so each order lists its returns in the order they were requested
    const returns = await prisma.orderReturn.findMany({
      where: { orderId: { in: [...orders.values()].map((order) => order.orderId) } },
      orderBy: { requestedAt: 'asc' },
    });
    // One moment for the whole email, so orders with the same promised date get the same urgency
    const now = new Date();
    // Most urgent first: in a long email about one problem, the orders to pick up first are on top
    const lines = [...orders.values()]
      .sort((a, b) => a.promisedDeliveryDate.getTime() - b.promisedDeliveryDate.getTime())
      .flatMap(({ orderId, orderNumber, promisedDeliveryDate }) => [
        `- ${orderNumber} · ${urgency(promisedDeliveryDate, now)}`,
        ...returns.filter((followUp) => followUp.orderId === orderId).map(followUpLine),
      ]);
    const text = [`Issue: ${problem}`, '', 'B2B orders affected:', ...lines].join('\n');
    await sendEmail(process.env.B2B_EMAIL_TO || 'supply-chain@gifts4u.local', `Issue on B2B orders: ${problem}`, text);
  } catch (error) {
    // Also when the returns can't be read: the issues are saved, so a failed email must not stop the events either
    console.error(`The B2B email about "${problem}" could not be sent:`, error);
  }
}

/**
 * Sends every waiting email now, without waiting for their 30 seconds. For a shutdown, so a restart doesn't lose them.
 * Their timers still run out later, but then find nothing to send.
 */
export async function sendAllB2bAlerts(): Promise<void> {
  await Promise.all([...waiting.keys()].map(sendB2bAlert));
}
