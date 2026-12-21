/**
 * The email with a message to a partner about an order (US-CT-32).
 *
 * @module lib/partnerEmail
 */
import { sendEmail } from './mailer.js';
import type { MessageRequest } from './messageRequest.js';

/** The contact address of a partner: `PARTNER_EMAIL_<PARTNER>` in .env, or else a local address that Mailpit catches. */
const contactAddress = (partner: MessageRequest['recipient']): string =>
  process.env[`PARTNER_EMAIL_${partner}`] || `${partner.toLowerCase()}@partners.gifts4u.local`;

/**
 * Emails a message about an order to the contact address of the partner.
 * The order number is in the subject and in the text, so it is still there when only the text is forwarded (US-CT-32 AC2).
 *
 * @param orderNumber - The order the message is about.
 * @param message - The partner that gets the message, and its text.
 * @throws When the email can't be sent, so the employee hears about it: the email is the message.
 */
export async function sendPartnerEmail(orderNumber: string, { recipient, body }: MessageRequest): Promise<void> {
  await sendEmail(contactAddress(recipient), `Message about order ${orderNumber}`, `Order: ${orderNumber}\n\n${body}`);
}
