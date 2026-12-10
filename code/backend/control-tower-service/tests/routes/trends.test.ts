/**
 * Integration tests for the /trends route: order.received in, orders per week out (US-CT-34).
 *
 * Runs against a real SQLite database in `data/test-trends-api.sqlite`.
 *
 * @module tests/routes/trends
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, orderReceived } from '../helpers/events.js';
import { localDay, weekStart } from '../../src/lib/period.js';

createTestDatabase('test-trends-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** Sends an order.received for a new order that the webshop received at `occurredAt`. */
const receiveOrderAt = (occurredAt: string) => {
  const orderId = randomUUID();
  const order = {
    ...orderReceived,
    order_id: orderId,
    order_number: `G4U-${orderId.slice(0, 8)}`,
    items: [{ order_item_id: randomUUID(), sku: 'MUG-WHT-330ML-001', quantity: 1 }],
  };
  return handleEvent({ ...envelope('order.received', order, 'WEBSHOP', orderId), occurred_at: occurredAt });
};

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /trends', () => {
  it('US-CT-34 AC1: shows the last 12 weeks by default, ending with this week', async () => {
    const res = await request(app).get('/trends');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(12);
    expect(res.body.data.at(-1).week_start_date).toBe(weekStart(localDay(new Date())).toISOString().slice(0, 10));
  });

  it('US-CT-34 AC1: counts the orders per week by the moment the webshop received them', async () => {
    await receiveOrderAt('2026-11-16T09:00:00Z');
    await receiveOrderAt('2026-11-24T10:00:00Z');
    // Sunday 23:59 in Amsterdam
    await receiveOrderAt('2026-11-29T22:59:00Z');

    const res = await request(app).get('/trends?from=2026-11-16&to=2026-11-29');

    expect(res.body.data).toEqual([
      { week_start_date: '2026-11-16', order_count: 1 },
      { week_start_date: '2026-11-23', order_count: 2 },
    ]);
  });

  it('US-CT-34 AC1: shows a week without orders as 0', async () => {
    await receiveOrderAt('2026-11-24T10:00:00Z');

    const res = await request(app).get('/trends?from=2026-11-16&to=2026-11-29');

    expect(res.body.data[0]).toEqual({ week_start_date: '2026-11-16', order_count: 0 });
  });

  it('US-CT-34 AC1: counts an order at Monday 00:30 in Amsterdam in the new week, though it is still Sunday in UTC', async () => {
    await receiveOrderAt('2026-11-22T23:30:00Z');

    const res = await request(app).get('/trends?from=2026-11-16&to=2026-11-29');

    expect(res.body.data).toEqual([
      { week_start_date: '2026-11-16', order_count: 0 },
      { week_start_date: '2026-11-23', order_count: 1 },
    ]);
  });

  it('does not count orders outside the period', async () => {
    // Sunday 23:59 and Monday 00:00 in Amsterdam, around the period
    await receiveOrderAt('2026-11-15T22:59:00Z');
    await receiveOrderAt('2026-11-29T23:00:00Z');

    const res = await request(app).get('/trends?from=2026-11-16&to=2026-11-29');

    expect(res.body.data.map((week: { order_count: number }) => week.order_count)).toEqual([0, 0]);
  });

  it('answers 400 VALIDATION_FAILED for an invalid date', async () => {
    const res = await request(app).get('/trends?from=2026-13-01');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'from must be a date as YYYY-MM-DD.' } });
  });
});
