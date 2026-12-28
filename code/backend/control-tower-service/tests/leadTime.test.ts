/**
 * Integration tests for US-CT-29: an alert for an open order that takes more than 20% longer than promised.
 *
 * Runs against a real SQLite database in `data/test-lead-time.sqlite`.
 *
 * @module tests/leadTime
 */
import { jest, describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from './helpers/events.js';
import { fakeConnection } from './helpers/connection.js';
import { subscribe } from '../src/lib/live.js';

createTestDatabase('test-lead-time');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { checkLeadTimes, startLeadTimeChecks } = await import('../src/leadTime.js');
const { app } = await import('../src/app.js');

/** The test order is promised in 5 days, so the limit of 120% is 6 days: 7 December, 12:00. */
const AT_LIMIT = new Date('2026-12-07T12:00:00Z');
/** A moment after the limit: the order takes 7.5 days. */
const TOO_LATE = new Date('2026-12-09T00:00:00Z');

/** The lead time alerts in the database: the notifications without an issue. */
const alerts = () => prisma.notification.findMany({ where: { exceptionId: null } });

beforeEach(async () => {
  await clearOrders(prisma);
  // A B2C order, so its issues send no B2B email
  await handleEvent(
    envelope('order.received', {
      ...orderReceived,
      customer_type: 'B2C',
      is_priority: false,
      placed_at: '2026-12-01T12:00:00Z',
      promised_delivery_date: '2026-12-06T12:00:00Z',
    }),
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('checkLeadTimes', () => {
  it('AC1: creates an unread alert when an open order takes more than 20% longer than promised', async () => {
    await checkLeadTimes(new Date(AT_LIMIT.getTime() + 1));

    expect(await alerts()).toEqual([expect.objectContaining({ orderId: ORDER_ID, isRead: false })]);
  });

  it('AC1: creates no alert at exactly 120%, although the promised date has passed', async () => {
    await checkLeadTimes(AT_LIMIT);

    expect(await alerts()).toEqual([]);
  });

  it('AC3: creates no second alert when the check runs again, also when the first one is read', async () => {
    await checkLeadTimes(TOO_LATE);
    await prisma.notification.updateMany({ data: { isRead: true } });

    await checkLeadTimes(new Date(TOO_LATE.getTime() + 60 * 60 * 1000));

    expect(await alerts()).toEqual([expect.objectContaining({ isRead: true, sentAt: TOO_LATE })]);
  });

  it('AC1: an order that already has a notification about an issue still gets its alert', async () => {
    await handleEvent(envelope('shipment.delayed', { order_id: ORDER_ID, ...exceptionInfo('CUSTOMS_DELAY', 'TIME') }, 'DHL'));

    await checkLeadTimes(TOO_LATE);

    expect(await prisma.notification.count()).toBe(2);
    expect(await alerts()).toHaveLength(1);
  });

  it('AC5: creates no alert for a delivered order', async () => {
    await handleEvent(envelope('shipment.delivered', { order_id: ORDER_ID, leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL'));

    await checkLeadTimes(TOO_LATE);

    expect(await alerts()).toEqual([]);
  });

  it('tells every open page about a new alert, and nothing when there is none', async () => {
    const browser = fakeConnection();
    subscribe(browser.res);

    await checkLeadTimes(AT_LIMIT);
    expect(browser.write).not.toHaveBeenCalled();

    await checkLeadTimes(TOO_LATE);
    expect(browser.write.mock.calls).toEqual([['data: orders-changed\n\n']]);
    browser.close();
  });
});

/** Tests for US-CT-29 AC2: the check runs by itself while the Control Tower is running. */
describe('startLeadTimeChecks', () => {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  let stop = () => {};

  /** Moves the fake clock and lets a check that starts then finish: setImmediate stays real, so the database can answer. */
  const wait = async (ms: number) => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 20; i++) await new Promise(setImmediate);
  };

  /** Starts the checks with a fake clock, a minute before `firstCheck`. */
  const startBefore = (firstCheck: Date) => {
    jest.useFakeTimers({ now: firstCheck.getTime() - MINUTE, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    stop = startLeadTimeChecks();
  };

  afterEach(() => {
    stop();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('AC2: checks a minute after the start', async () => {
    startBefore(TOO_LATE);

    await wait(MINUTE);

    expect(await alerts()).toEqual([expect.objectContaining({ sentAt: TOO_LATE })]);
  });

  it('AC5: creates no alert for an order that was delivered while the Control Tower was down', async () => {
    startBefore(TOO_LATE);
    await wait(MINUTE - 1);

    // It waited in RabbitMQ and is handled after the start
    await handleEvent(envelope('shipment.delivered', { order_id: ORDER_ID, leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL'));
    await wait(HOUR);

    expect(await alerts()).toEqual([]);
  });

  it('AC2: checks again an hour after the start, not earlier', async () => {
    // The first check is at the limit, so it gives no alert yet
    startBefore(AT_LIMIT);

    await wait(HOUR - 1);
    expect(await alerts()).toEqual([]);

    await wait(1);
    expect(await alerts()).toEqual([expect.objectContaining({ sentAt: new Date(AT_LIMIT.getTime() - MINUTE + HOUR) })]);
  });

  it('logs a check that fails, and checks again an hour later', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('database is locked');
    const findMany = jest.spyOn(prisma.trackedOrder, 'findMany').mockRejectedValueOnce(error);

    startBefore(TOO_LATE);
    await wait(MINUTE);
    expect(consoleError).toHaveBeenCalledWith('Could not check the lead times, trying again in an hour:', error);

    await wait(HOUR);
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(await alerts()).toHaveLength(1);
  });
});

/** Tests for the alert in the API response. */
describe('a lead time alert in GET /notifications', () => {
  it('AC4: shows the order number, the promised and the current lead time, and who has to act next', async () => {
    await checkLeadTimes(TOO_LATE);

    const res = await request(app).get('/notifications');

    expect(res.body.data).toEqual([
      {
        notification_id: expect.any(String),
        order_id: ORDER_ID,
        order_number: 'G4U-2026-000123',
        // No partner reported an issue
        exception_type: null,
        message: 'Lead time 7.5 days, promised 5.0 days',
        // A new order waits for the Warehouse
        responsible_partner: 'WAREHOUSE',
        is_read: false,
        sent_at: TOO_LATE.toISOString(),
      },
    ]);
  });
});
