/**
 * Sends emails over SMTP, such as the B2B issue email of US-CT-26.
 * In development Mailpit catches them on `smtp://localhost:1025`, so no email leaves the machine.
 *
 * @module lib/mailer
 */
import nodemailer from 'nodemailer';

/** One SMTP setup for the whole service, from SMTP_URL in .env. */
const transport = nodemailer.createTransport(process.env.SMTP_URL || 'smtp://localhost:1025');

/**
 * Sends one plain text email from EMAIL_FROM.
 *
 * @example
 * await sendEmail('supply-chain@gifts4u.local', 'Issue on B2B orders: Printer 2 broke down', 'G4U-2026-000123');
 *
 * @throws When the SMTP server can't be reached or refuses the email.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  await transport.sendMail({ from: process.env.EMAIL_FROM || 'control-tower@gifts4u.local', to, subject, text });
}
