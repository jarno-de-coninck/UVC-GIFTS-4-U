/**
 * The email about issues on B2B orders (US-CT-26). B2B orders are priority orders, so every issue on one is
 * emailed to B2B_EMAIL_TO within 1 minute. The orders of one problem that arrive close together, like one
 * machine breakdown for many orders, are collected and sent as one email.
 *
 * @module lib/b2bAlerts
 */
import { sendEmail } from './mailer.js';

/** How long the orders of one problem are collected before the email goes out: well within the 1 minute of the AC. */
export const COLLECT_MS = 30_000;

/** The order numbers per problem that wait to be emailed. */
const waiting = new Map<string, string[]>();

/**
 * Queues a B2B order for the email about `problem`. The first order of a problem starts its 30 seconds;
 * the orders that follow within them go in the same email.
 *
 * @param problem - What went wrong, for example "MACHINE_BREAKDOWN: Printer 2 broke down". The same text is the same email.
 * @param orderNumber - The B2B order the issue is on.
 */
export function queueB2bAlert(problem: string, orderNumber: string): void {
  const orders = waiting.get(problem);
  if (orders) {
    // One order hit twice by the same problem, like a delayed reprint, is listed once
    if (!orders.includes(orderNumber)) orders.push(orderNumber);
    return;
  }
  waiting.set(problem, [orderNumber]);
  // unref: a waiting email never keeps the process, or a test run, open
  setTimeout(() => void sendB2bAlert(problem), COLLECT_MS).unref();
}

/**
 * Emails the collected orders of `problem` to B2B_EMAIL_TO. Exported, so tests don't have to wait 30 seconds.
 * A failed send is only logged: the issues are already saved, and a mail server that is down must not stop the events.
 *
 * @param problem - The problem as it was queued.
 */
export async function sendB2bAlert(problem: string): Promise<void> {
  const orders = waiting.get(problem) ?? [];
  waiting.delete(problem);
  if (orders.length === 0) return;
  const text = [`Issue: ${problem}`, '', 'B2B orders affected:', ...orders.map((orderNumber) => `- ${orderNumber}`)].join('\n');
  try {
    await sendEmail(process.env.B2B_EMAIL_TO || 'supply-chain@gifts4u.local', `Issue on B2B orders: ${problem}`, text);
  } catch (error) {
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
