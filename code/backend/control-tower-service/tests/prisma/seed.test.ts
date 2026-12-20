/**
 * Integration tests for the seed script (US-CT-15 AC1).
 *
 * Runs against a real SQLite database in `data/test-seed.sqlite`.
 *
 * @module tests/prisma/seed
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';

const sendEmail = jest.fn<(to: string, subject: string, text: string) => Promise<void>>().mockResolvedValue(undefined);
jest.unstable_mockModule('../../src/lib/mailer.js', () => ({ sendEmail }));

createTestDatabase('test-seed');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { sendAllB2bAlerts } = await import('../../src/lib/b2bAlerts.js');
const { app } = await import('../../src/app.js');
const { seedOrders } = await import('../../prisma/seed.js');

/** Enough for every status, issue and return, and much faster than 1,000. */
const ORDERS = 100;

beforeAll(async () => {
  await seedOrders(ORDERS);
}, 60_000);

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for the orders the seed script makes. */
describe('seedOrders', () => {
  it('US-CT-15 AC1: makes only orders that are open in the overview', async () => {
    const res = await request(app).get('/orders');

    expect(res.body.total).toBe(ORDERS);
    expect(await prisma.trackedOrder.count()).toBe(ORDERS);
  });

  it('US-CT-15 AC1: makes realistic orders: every status, B2B and B2C, one or two products, issues and returns', async () => {
    const orders = await prisma.trackedOrder.findMany({ include: { items: true, exceptions: true, returns: true } });

    expect(new Set(orders.map((order) => order.currentStatus))).toEqual(
      new Set(['ORDER_RECEIVED', 'STOCK_RESERVED', 'SENT_TO_PRINT', 'PRINTING', 'READY_TO_SHIP', 'IN_TRANSIT', 'DELIVERED']),
    );
    expect(orders.filter((order) => order.customerType === 'B2B')).toHaveLength(20);
    expect(orders.filter((order) => order.isPriority)).toHaveLength(20);
    expect(new Set(orders.map((order) => order.items.length))).toEqual(new Set([1, 2]));
    expect(orders.flatMap((order) => order.exceptions).length).toBeGreaterThan(0);
    // Only a delivered order can have a return
    expect(orders.filter((order) => order.returns.length > 0).map((order) => order.currentStatus)).toEqual(Array(8).fill('DELIVERED'));
  });

  it('never dates an event in the future or before its order was placed', async () => {
    const events = await prisma.orderEvent.findMany({ orderBy: { occurredAt: 'asc' } });

    expect(events.at(-1)!.occurredAt.getTime()).toBeLessThanOrEqual(Date.now());
    const seen = new Set<string | null>();
    for (const event of events) {
      if (event.eventType !== 'order.received') expect(seen).toContain(event.orderId);
      seen.add(event.orderId);
    }
  });

  it('sends no emails', async () => {
    await sendAllB2bAlerts();

    expect(sendEmail).not.toHaveBeenCalled();
  });
});
