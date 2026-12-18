/**
 * Integration tests for US-CT-39: an event that arrives again is ignored.
 *
 * Runs against a real SQLite database in `data/test-duplicates.sqlite`; the mailer is a fake, so no SMTP server is needed.
 *
 * @module tests/duplicates
 */
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from './helpers/events.js';

/** Fake mailer: records every email instead of sending it. */
const sendEmail = jest.fn<(to: string, subject: string, text: string) => Promise<void>>();
jest.unstable_mockModule('../src/lib/mailer.js', () => ({ sendEmail }));

createTestDatabase('test-duplicates');

// Imported after the mock and the test database, because they are used when these modules load
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { sendB2bAlert, sendAllB2bAlerts } = await import('../src/lib/b2bAlerts.js');

/** The problem of a machine breakdown reported with exceptionInfo(): its type and reason, as the B2B email names it. */
const BREAKDOWN = 'MACHINE_BREAKDOWN: Test: MACHINE_BREAKDOWN';

/** PRINTZ reports a machine breakdown on the test order. Each call is a new event with its own event_id. */
const breakdown = () =>
  envelope('print.delayed', { order_id: ORDER_ID, print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', is_reprint: false, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ');

/** Records the info log instead of printing it: every duplicate logs one line (AC5), which would fill the test output. */
const info = jest.spyOn(console, 'info').mockImplementation(() => {});

beforeEach(async () => {
  // A B2B email an earlier test queued but did not send goes out now, before the fake mailer is reset
  await sendAllB2bAlerts();
  sendEmail.mockReset().mockResolvedValue();
  await clearOrders(prisma);
  // The order of the helpers is a B2B order
  await handleEvent(envelope('order.received', orderReceived));
  info.mockClear();
});

afterAll(async () => {
  info.mockRestore();
  await prisma.$disconnect();
});

/** Tests for US-CT-39: an event with an event_id that was already processed changes nothing. */
describe('an event that arrives again', () => {
  it('AC2: leaves the status and the event history of the order unchanged', async () => {
    const started = envelope('print.started', { order_id: ORDER_ID }, 'PRINTZ');
    await handleEvent(started);
    await handleEvent(envelope('print.ready_to_ship', { order_id: ORDER_ID }, 'PRINTZ'));
    const before = await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });

    await handleEvent(started);

    // Not back to printing, and the last update stays the same
    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toEqual(before);
    // order.received, print.started and print.ready_to_ship: print.started only once
    expect(await prisma.orderEvent.count({ where: { orderId: ORDER_ID } })).toBe(3);
  });

  it('AC3: creates no second issue for an issue event that arrives again, and no error', async () => {
    const delayed = breakdown();
    await handleEvent(delayed);

    await expect(handleEvent(delayed)).resolves.toBeUndefined();

    expect(await prisma.orderException.count({ where: { orderId: ORDER_ID } })).toBe(1);
  });

  it('AC4: sends no second B2B email for an issue on a B2B order that arrives again', async () => {
    const delayed = breakdown();
    await handleEvent(delayed);
    await handleEvent(delayed);

    await sendB2bAlert(BREAKDOWN);
    // Nothing waits anymore: the duplicate queued no second email
    await sendAllB2bAlerts();

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][2].match(/G4U-2026-000123/g)).toHaveLength(1);
  });

  it('AC5: logs a skipped event as info, with its event_id and type, and not as an error', async () => {
    const error = jest.spyOn(console, 'error');
    const delayed = breakdown();
    await handleEvent(delayed);

    try {
      await handleEvent(delayed);

      expect(info).toHaveBeenCalledTimes(1);
      expect(info).toHaveBeenCalledWith(`Skipped duplicate event ${delayed.event_id} (print.delayed): already handled`);
      expect(error).not.toHaveBeenCalled();
    } finally {
      // Also when an expect fails, so the other tests log errors as normal
      error.mockRestore();
    }
  });

  it('logs nothing as info for an event that arrives for the first time', async () => {
    await handleEvent(breakdown());

    expect(info).not.toHaveBeenCalled();
  });
});

/** Tests for US-CT-40 AC4: the handler saved its data, but the event log failed, so the event is tried again. */
describe('an event that was saved halfway', () => {
  /** Handles the event and removes it from the event log again, as if writing the log had failed. */
  async function handleHalfway(event: ReturnType<typeof envelope>): Promise<void> {
    await handleEvent(event);
    await prisma.orderEvent.delete({ where: { eventId: event.event_id } });
  }

  it('AC4: a retry of order.received keeps the one order with its items, and adds the event to its history', async () => {
    // Without the order of beforeEach
    await clearOrders(prisma);
    const received = envelope('order.received', orderReceived);
    await handleHalfway(received);

    await handleEvent(received);

    const orders = await prisma.trackedOrder.findMany({ include: { items: true, events: true } });
    expect(orders).toHaveLength(1);
    expect(orders[0].items).toHaveLength(orderReceived.items.length);
    expect(orders[0].events.map((event) => event.eventId)).toEqual([received.event_id]);
  });

  it('AC4: a retry of an issue event keeps the one issue, and adds the event to the history of the order', async () => {
    const delayed = breakdown();
    await handleHalfway(delayed);

    await handleEvent(delayed);

    expect(await prisma.orderException.count({ where: { orderId: ORDER_ID } })).toBe(1);
    expect(await prisma.orderEvent.count({ where: { eventId: delayed.event_id, orderId: ORDER_ID } })).toBe(1);
  });
});
