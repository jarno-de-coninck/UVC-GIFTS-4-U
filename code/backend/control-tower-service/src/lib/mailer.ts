/**
 * Sends emails over SMTP, such as the B2B issue email of US-CT-26.
 * In development Mailpit catches them on `smtp://localhost:1025`, so no email leaves the machine.
 *
 * @module lib/mailer
 */
import nodemailer from 'nodemailer';

/** How long to wait for an SMTP server that doesn't answer: an employee who messages a partner waits for the result (US-CT-32). */
const TIMEOUT_MS = 10_000;

/** One SMTP setup for the whole service, from SMTP_URL in .env. */
const transport = nodemailer.createTransport({
  url: process.env.SMTP_URL || 'smtp://localhost:1025',
  connectionTimeout: TIMEOUT_MS,
  greetingTimeout: TIMEOUT_MS,
  socketTimeout: TIMEOUT_MS,
});

/**
 * Sends one plain text email from EMAIL_FROM.
 *
 * @example
 * await sendEmail('supply-chain@gifts4u.local', 'Issue on B2B orders: Printer 2 broke down', 'G4U-2026-000123');
 *
 * @throws When the SMTP server can't be reached, doesn't answer within {@link TIMEOUT_MS} or refuses the email.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  await transport.sendMail({ from: process.env.EMAIL_FROM || 'control-tower@gifts4u.local', to, subject, text });
}
