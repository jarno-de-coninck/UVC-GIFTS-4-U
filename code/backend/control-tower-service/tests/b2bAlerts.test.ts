/**
 * Integration tests for US-CT-26: an email when a B2B order has an issue.
 *
 * Runs against a real SQLite database in `data/test-b2b-alerts.sqlite`; the mailer is a fake, so no SMTP server is needed.
 *
 * @module tests/b2bAlerts
 */
import { jest, describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, OCCURRED_AT, ORDER_ID } from './helpers/events.js';

/** Fake mailer: records every email instead of sending it. */
const sendEmail = jest.fn<(to: string, subject: string, text: string) => Promise<void>>();
jest.unstable_mockModule('../src/lib/mailer.js', () => ({ sendEmail }));

createTestDatabase('test-b2b-alerts');

// Imported after the mock and the test database, because they are used when these modules load
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { queueB2bAlert, sendB2bAlert, sendAllB2bAlerts, urgency, COLLECT_MS } = await import('../src/lib/b2bAlerts.js');

/** The problem of a machine breakdown reported by PRINTZ with exceptionInfo(): its type, partner and reason. */
const BREAKDOWN = 'MACHINE_BREAKDOWN (PRINTZ): Test: MACHINE_BREAKDOWN';

/** A second order with its own item, so a test can have two B2B orders or a B2C one. Promised as the first order, unless given. */
const OTHER_ID = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
const receiveOther = (customerType: 'B2B' | 'B2C', promisedDeliveryDate = orderReceived.promised_delivery_date) =>
  handleEvent(
    envelope(
      'order.received',
      {
        ...orderReceived,
        order_id: OTHER_ID,
        order_number: 'G4U-2026-000124',
        customer_type: customerType,
        promised_delivery_date: promisedDeliveryDate,
        items: [{ order_item_id: '8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d', sku: 'MUG-WHT-330ML-001', quantity: 1 }],
      },
      'WEBSHOP',
      OTHER_ID,
    ),
  );

/** PRINTZ reports a machine breakdown on one order. */
const breakdown = (orderId: string) =>
  handleEvent(
    envelope('print.delayed', { order_id: orderId, print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', is_reprint: false, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ', orderId),
  );

beforeEach(async () => {
  sendEmail.mockReset().mockResolvedValue();
  await clearOrders(prisma);
  // The order of the helpers is a B2B order
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-26 AC1, AC2, AC3 and AC5: an issue on a B2B order is emailed to the configured address. */
describe('the B2B issue email', () => {
  it('AC1: emails an issue on a B2B order to the configured address, with the order and the problem', async () => {
    await breakdown(ORDER_ID);

    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail).toHaveBeenCalledWith('supply-chain@gifts4u.local', `Issue on B2B orders: ${BREAKDOWN}`, expect.stringContaining('- G4U-2026-000123'));
  });

  it('AC1: sends to B2B_EMAIL_TO when it is set', async () => {
    process.env.B2B_EMAIL_TO = 'planning@gifts4u.local';
    await breakdown(ORDER_ID);

    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail).toHaveBeenCalledWith('planning@gifts4u.local', expect.any(String), expect.any(String));
    delete process.env.B2B_EMAIL_TO;
  });

  it('US-CT-10: names the partner that has to solve the issue', async () => {
    await breakdown(ORDER_ID);

    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail.mock.calls[0][2]).toContain('Issue: MACHINE_BREAKDOWN (PRINTZ): Test: MACHINE_BREAKDOWN');
  });

  it('US-CT-10 AC5: says "unknown partner" for an issue from a sender that is not a supply chain partner', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('WRONG_ADDRESS', 'QUALITY') }, 'WEBSHOP'));

      await sendB2bAlert('WRONG_ADDRESS (unknown partner): Test: WRONG_ADDRESS');

      expect(sendEmail).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('AC5: sends no email for an issue on a B2C order', async () => {
    await receiveOther('B2C');

    await breakdown(OTHER_ID);
    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('AC2: sends one email listing every B2B order of the same problem', async () => {
    await receiveOther('B2B');

    await breakdown(ORDER_ID);
    await breakdown(OTHER_ID);
    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][2]).toContain('- G4U-2026-000123');
    expect(sendEmail.mock.calls[0][2]).toContain('- G4U-2026-000124');
  });

  it('AC3: shows the urgency of every order at the moment the email is sent', async () => {
    // Promised on 2 Dec 17:00 and 30 Nov 12:00
    await receiveOther('B2B', '2026-11-30T12:00:00Z');
    await breakdown(ORDER_ID);
    await breakdown(OTHER_ID);
    // The clock is faked only now: the database work above needs real timers. finally: also back when the send fails
    jest.useFakeTimers({ now: new Date('2026-11-29T17:00:00Z') });
    try {
      await sendB2bAlert(BREAKDOWN);
    } finally {
      jest.useRealTimers();
    }

    expect(sendEmail.mock.calls[0][2]).toContain('- G4U-2026-000123 · 3 days left');
    expect(sendEmail.mock.calls[0][2]).toContain('- G4U-2026-000124 · Urgent');
  });

  it('AC3: lists the most urgent order first', async () => {
    await receiveOther('B2B', '2026-11-30T12:00:00Z');
    // The later order first, so the order of arrival and the urgency differ
    await breakdown(ORDER_ID);
    await breakdown(OTHER_ID);

    await sendB2bAlert(BREAKDOWN);

    const text = sendEmail.mock.calls[0][2];
    expect(text.indexOf('G4U-2026-000124')).toBeLessThan(text.indexOf('G4U-2026-000123'));
  });

  it('lists an order hit twice by the same problem only once', async () => {
    await breakdown(ORDER_ID);
    // A second print.delayed with its own event id, like a reprint that breaks down too
    await handleEvent(
      envelope('print.delayed', { order_id: ORDER_ID, print_job_id: '5d4c3b2a-1f0e-4d8c-9b7a-6e5d4c3b2a1f', is_reprint: true, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ'),
    );

    await sendB2bAlert(BREAKDOWN);

    expect(await prisma.orderException.count()).toBe(2);
    expect(sendEmail.mock.calls[0][2].match(/G4U-2026-000123/g)).toHaveLength(1);
  });

  it('sends no email for an issue on an order the Control Tower does not know', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await breakdown(OTHER_ID);
    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('logs a failed send and keeps the issue, so a mail server that is down never stops the events', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:1025'));
    await breakdown(ORDER_ID);

    await sendB2bAlert(BREAKDOWN);

    expect(error).toHaveBeenCalledWith(expect.stringContaining(BREAKDOWN), expect.any(Error));
    expect(await prisma.orderException.count()).toBe(1);
    error.mockRestore();
  });
});

/** Tests for US-CT-26 AC4: the returns of an affected B2B order are listed under it as follow-up complaints. */
describe('the follow-up complaints in the B2B issue email', () => {
  const FIRST_RETURN = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
  const SECOND_RETURN = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

  /** The customer of the test order asks for a return, at `occurredAt`. */
  const requestReturn = (returnId: string, reason: string, occurredAt = OCCURRED_AT) =>
    handleEvent({
      ...envelope('return.requested', { return_id: returnId, order_id: ORDER_ID, order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', sku: 'TSH-BLK-L-001', quantity: 1, reason }),
      occurred_at: occurredAt,
    });

  /** The email text of the breakdown on the test order. */
  const emailAfterBreakdown = async () => {
    await breakdown(ORDER_ID);
    await sendB2bAlert(BREAKDOWN);
    return sendEmail.mock.calls[0][2];
  };

  it('AC4: lists a return of the affected order under it', async () => {
    await requestReturn(FIRST_RETURN, 'DAMAGED');

    expect(await emailAfterBreakdown()).toContain('- G4U-2026-000123 · Urgent\n  Follow-up: return requested (DAMAGED)');
  });

  it('AC4: shows the outcome once the webshop agreed one', async () => {
    await requestReturn(FIRST_RETURN, 'WRONG_PRINT');
    await handleEvent(envelope('return.resolved', { return_id: FIRST_RETURN, order_id: ORDER_ID, order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', resolution: 'REPRINT', requires_physical_return: false }));

    expect(await emailAfterBreakdown()).toContain('  Follow-up: return assessed (WRONG_PRINT), outcome REPRINT');
  });

  it('AC4: lists several returns oldest first', async () => {
    // The newer return arrives first, so the order of arrival and of requesting differ
    await requestReturn(SECOND_RETURN, 'DAMAGED', '2026-11-25T10:00:00Z');
    await requestReturn(FIRST_RETURN, 'WRONG_PRODUCT', '2026-11-20T10:00:00Z');

    const text = await emailAfterBreakdown();

    expect(text.indexOf('(WRONG_PRODUCT)')).toBeLessThan(text.indexOf('(DAMAGED)'));
  });

  it('AC4: lists only the returns of the order itself', async () => {
    // Both orders in one email, only the test order has a return
    await receiveOther('B2B');
    await requestReturn(FIRST_RETURN, 'DAMAGED');

    await breakdown(ORDER_ID);
    await breakdown(OTHER_ID);
    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail.mock.calls[0][2].match(/Follow-up/g)).toHaveLength(1);
  });

  it('AC4: lists a return requested while the email is still being collected', async () => {
    await breakdown(ORDER_ID);
    // Within the 30 seconds before the email goes out
    await requestReturn(FIRST_RETURN, 'DAMAGED');

    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail.mock.calls[0][2]).toContain('  Follow-up: return requested (DAMAGED)');
  });

  it('AC4: shows the newest step of a return that moved on while the email was being collected', async () => {
    await requestReturn(FIRST_RETURN, 'WRONG_PRINT');
    await breakdown(ORDER_ID);
    await handleEvent(envelope('return.resolved', { return_id: FIRST_RETURN, order_id: ORDER_ID, order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', resolution: 'REPRINT', requires_physical_return: false }));

    await sendB2bAlert(BREAKDOWN);

    expect(sendEmail.mock.calls[0][2]).toContain('outcome REPRINT');
  });

  it('AC4: adds no follow-up line for an order without returns', async () => {
    expect(await emailAfterBreakdown()).not.toContain('Follow-up');
  });
});

/** Tests for US-CT-26 AC3: the urgency of one order, from its promised delivery date. */
describe('urgency', () => {
  const now = new Date('2026-12-01T12:00:00Z');

  it('AC3: shows the days left until the promised delivery date', () => {
    expect(urgency(new Date('2026-12-04T12:00:00Z'), now)).toBe('3 days left');
  });

  it('AC3: rounds a part of a day up, so a little over 1 day is not urgent yet', () => {
    expect(urgency(new Date('2026-12-02T18:00:00Z'), now)).toBe('2 days left');
  });

  it('AC3: shows "Urgent" at exactly 1 day', () => {
    expect(urgency(new Date('2026-12-02T12:00:00Z'), now)).toBe('Urgent');
  });

  it('AC3: shows "Urgent" when the promised delivery date has already passed', () => {
    expect(urgency(new Date('2026-11-30T12:00:00Z'), now)).toBe('Urgent');
  });
});

/** Tests for US-CT-26 AC1: the email goes out by itself within 1 minute. Fake timers, so no test waits 30 seconds. */
describe('the timing of the B2B issue email', () => {
  /** A queued order by its number; these tests are about when the email goes, so every order is promised the same date. */
  const queued = (orderNumber: string) => ({ orderId: orderNumber, orderNumber, promisedDeliveryDate: new Date('2026-12-02T17:00:00Z') });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('AC1: sends the email after collecting for 30 seconds, within the minute of the AC', async () => {
    queueB2bAlert('PRINT_FAILED: Colours came out wrong', queued('G4U-2026-000123'));

    await jest.advanceTimersByTimeAsync(COLLECT_MS - 1);
    expect(sendEmail).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(COLLECT_MS).toBeLessThan(60_000);
  });

  it('puts an order that comes within the 30 seconds in the same email, and starts a new email after it', async () => {
    queueB2bAlert('PRINT_FAILED: Colours came out wrong', queued('G4U-2026-000123'));
    await jest.advanceTimersByTimeAsync(10_000);
    queueB2bAlert('PRINT_FAILED: Colours came out wrong', queued('G4U-2026-000124'));

    await jest.advanceTimersByTimeAsync(COLLECT_MS);
    queueB2bAlert('PRINT_FAILED: Colours came out wrong', queued('G4U-2026-000125'));
    await jest.advanceTimersByTimeAsync(COLLECT_MS);

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[0][2]).toContain('- G4U-2026-000124');
    expect(sendEmail.mock.calls[1][2]).toContain('- G4U-2026-000125');
    expect(sendEmail.mock.calls[1][2]).not.toContain('- G4U-2026-000123');
  });

  it('sends every waiting email at once on a shutdown, and not again when their 30 seconds run out', async () => {
    queueB2bAlert('PRINT_FAILED: Colours came out wrong', queued('G4U-2026-000123'));
    queueB2bAlert('LOST_PACKAGE: Parcel not found at the depot', queued('G4U-2026-000124'));

    await sendAllB2bAlerts();
    expect(sendEmail).toHaveBeenCalledTimes(2);

    await jest.advanceTimersByTimeAsync(COLLECT_MS);
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });
});
