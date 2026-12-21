/**
 * Tests for the mailer, against a small SMTP server in the test itself.
 *
 * @module tests/lib/mailer
 */
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { describe, it, expect, afterAll } from '@jest/globals';

/** Everything the mailer sent to the server. */
let received = '';
/** The open connections, so the test can close them. */
const sockets: Socket[] = [];

/** Answers every SMTP command with OK, except while it is silent: then it accepts the connection and says nothing. */
let silent = false;
const server = createServer((socket) => {
  sockets.push(socket);
  if (silent) return;
  let readingText = false;
  socket.write('220 test server\r\n');
  socket.on('data', (data) => {
    received += data;
    if (readingText) {
      // The text of an email ends with a line with only a dot
      if (!received.endsWith('\r\n.\r\n')) return;
      readingText = false;
      socket.write('250 OK\r\n');
    } else if (data.toString().startsWith('DATA')) {
      readingText = true;
      socket.write('354 Go ahead\r\n');
    } else {
      socket.write('250 OK\r\n');
    }
  });
});
await new Promise<void>((resolve) => server.listen(0, resolve));
process.env.SMTP_URL = `smtp://localhost:${(server.address() as AddressInfo).port}`;

// Imported after SMTP_URL is set, because the mailer reads it when it loads
const { sendEmail } = await import('../../src/lib/mailer.js');

afterAll(() => {
  sockets.forEach((socket) => socket.destroy());
  server.close();
});

describe('sendEmail', () => {
  it('sends the email to the server in SMTP_URL', async () => {
    await sendEmail('dhl@partners.gifts4u.local', 'Message about order G4U-2026-000123', 'Can you deliver before Friday?');

    expect(received).toContain('RCPT TO:<dhl@partners.gifts4u.local>');
    expect(received).toContain('Subject: Message about order G4U-2026-000123');
    expect(received).toContain('Can you deliver before Friday?');
  });

  it('gives up after 10 seconds when the server does not answer, so the employee is not kept waiting', async () => {
    silent = true;

    // Longer than the 10 seconds, shorter than the 30 seconds nodemailer waits by default
    await expect(sendEmail('dhl@partners.gifts4u.local', 'Subject', 'Text')).rejects.toThrow();
  }, 15_000);
});
