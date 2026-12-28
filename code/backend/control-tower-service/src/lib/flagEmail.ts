/**
 * The email about a flagged order (US-CT-25).
 *
 * @module lib/flagEmail
 */
import { sendEmail } from './mailer.js';
import type { FlagRequest } from './flagRequest.js';

/**
 * Emails the order number, the issue and the responsible partner of a flagged order to FLAG_EMAIL_TO.
 * A failed send is only logged: the flag is already saved, and a mail server that is down must not stop the employee.
 *
 * @param orderNumber - The order that was flagged.
 * @param flag - The issue the employee described, and the partner that has to solve it.
 */
export async function sendFlagEmail(orderNumber: string, { issue, responsible_partner }: FlagRequest): Promise<void> {
  // The issue last, because it can be several lines long
  const text = [`Order: ${orderNumber}`, `Responsible partner: ${responsible_partner}`, '', 'Issue:', issue].join('\n');
  try {
    await sendEmail(process.env.FLAG_EMAIL_TO || 'supply-chain@gifts4u.local', `Flagged order ${orderNumber}`, text);
  } catch (error) {
    console.error(`The email about flagged order ${orderNumber} could not be sent:`, error);
  }
}
