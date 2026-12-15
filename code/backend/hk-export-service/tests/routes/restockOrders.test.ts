/**
 * Supertest tests for the restock order endpoints (US-HK-06 AC1 and AC2, backend part, US-HK-04 AC1 and AC3, US-HK-05 AC1 and AC4, and US-HK-07 AC1, AC2 and AC3).
 *
 * Mounts the router on its own Express app with a real, migrated SQLite test
 * database, so the tests prove what the API returns from the HK database.
 *
 * @module tests/routes/restockOrders
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createRestockOrdersRouter } from '../../src/routes/restockOrders.js';

const OLDER_ID = '11111111-1111-4111-8111-111111111111';
const NEWER_ID = '22222222-2222-4222-8222-222222222222';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

let prisma: PrismaClient;
let app: express.Express;

/** Saves a confirmed restock order of 50 × MUG-WHT-330ML-001 created at `createdAt`. */
const addOrder = (restockOrderId: string, createdAt: string) =>
  prisma.supplierRestockOrder.create({
    data: {
      restockOrderId,
      sku: 'MUG-WHT-330ML-001',
      quantityOrdered: 50,
      createdAt: new Date(createdAt),
      expectedDeliveryDate: new Date('2026-12-16T10:00:00Z'),
    },
  });

beforeAll(async () => {
  createTestDatabase('test-restock-orders-api');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  // express.json() as in app.ts, so the POST body is parsed
  app = express().use(express.json()).use(createRestockOrdersRouter(prisma));
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.dispatchException.deleteMany();
  await prisma.supplierRestockOrder.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /restock-orders', () => {
  it('returns every restock order with the fields of the API specification', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).get('/restock-orders');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        restock_order_id: OLDER_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 50,
        quantity_dispatched: 0,
        status: 'CONFIRMED',
        expected_delivery_date: '2026-12-16T10:00:00.000Z',
        created_at: '2026-12-02T10:00:00.000Z',
        dispatched_at: null,
        exceptions: [],
      },
    ]);
  });

  it('returns the newest restock order first', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
    await addOrder(NEWER_ID, '2026-12-03T10:00:00Z');

    const res = await request(app).get('/restock-orders');

    expect(res.body.data.map((order: { restock_order_id: string }) => order.restock_order_id)).toEqual([NEWER_ID, OLDER_ID]);
  });

  it('returns an empty page when there are no restock orders', async () => {
    const res = await request(app).get('/restock-orders');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], page: 1, page_size: 25, total: 0 });
  });

  it('returns the requested page with the total number of restock orders', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
    await addOrder(NEWER_ID, '2026-12-03T10:00:00Z');

    const res = await request(app).get('/restock-orders?page=2&page_size=1');

    expect(res.body).toMatchObject({ page: 2, page_size: 1, total: 2 });
    expect(res.body.data.map((order: { restock_order_id: string }) => order.restock_order_id)).toEqual([OLDER_ID]);
  });

  it.each([
    ['page', 'page=0'],
    ['page_size', 'page_size=abc'],
  ])('returns 400 VALIDATION_FAILED for an invalid %s', async (field, query) => {
    const res = await request(app).get(`/restock-orders?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.message).toContain(field);
  });
});

describe('GET /restock-orders/:restockOrderId', () => {
  it('returns the restock order with its exceptions', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
    await prisma.dispatchException.create({
      data: {
        exceptionId: '33333333-3333-4333-8333-333333333333',
        restockOrderId: OLDER_ID,
        problemDimension: 'TIME',
        reason: 'Container ship delayed',
        revisedDeliveryDate: new Date('2026-12-23T10:00:00Z'),
        createdAt: new Date('2026-12-04T09:00:00Z'),
      },
    });

    const res = await request(app).get(`/restock-orders/${OLDER_ID}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ restock_order_id: OLDER_ID, sku: 'MUG-WHT-330ML-001', status: 'CONFIRMED' });
    expect(res.body.exceptions).toEqual([
      {
        exception_id: '33333333-3333-4333-8333-333333333333',
        restock_order_id: OLDER_ID,
        exception_type: 'DISPATCH_DELAY',
        problem_dimension: 'TIME',
        reason: 'Container ship delayed',
        revised_delivery_date: '2026-12-23T10:00:00.000Z',
        created_at: '2026-12-04T09:00:00.000Z',
      },
    ]);
  });

  it('returns 404 NOT_FOUND for an unknown restock order', async () => {
    const res = await request(app).get(`/restock-orders/${UNKNOWN_ID}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Restock order ${UNKNOWN_ID} does not exist` } });
  });
});

describe('GET /restock-orders/stream', () => {
  it('answers with the live stream, not as a restock order id (US-HK-06 AC2)', async () => {
    // A HEAD request ends as soon as the headers are in, so the open stream doesn't keep the test waiting
    const res = await request(app).head('/restock-orders/stream');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream');
  });
});

describe('POST /restock-orders/:restockOrderId/dispatch', () => {
  it('returns 200 with the dispatched restock order', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 50 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      restock_order_id: OLDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantity_ordered: 50,
      quantity_dispatched: 50,
      status: 'DISPATCHED',
      exceptions: [],
    });
    expect(res.body.dispatched_at).toEqual(expect.any(String));
  });

  it('writes a restock.dispatched and a transport.requested to the outbox', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 50 });

    const rows = await prisma.outboxEvent.findMany({ orderBy: { eventType: 'asc' } });
    expect(rows).toEqual([
      expect.objectContaining({ eventType: 'restock.dispatched', correlationId: OLDER_ID }),
      expect.objectContaining({ eventType: 'transport.requested', correlationId: OLDER_ID }),
    ]);
  });

  it('returns 200 with PARTIALLY_DISPATCHED for a smaller quantity than ordered (US-HK-05 AC1)', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 20 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ quantity_ordered: 50, quantity_dispatched: 20, status: 'PARTIALLY_DISPATCHED' });
  });

  it.each([
    ['missing', {}],
    ['0', { quantity_dispatched: 0 }],
    ['negative', { quantity_dispatched: -5 }],
    ['not a whole number', { quantity_dispatched: 2.5 }],
    ['text', { quantity_dispatched: '20' }],
  ])('returns 400 VALIDATION_FAILED when quantity_dispatched is %s and changes nothing (US-HK-05 AC4)', async (_case, body) => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.message).toContain('quantity_dispatched');
    expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: OLDER_ID } })).toMatchObject({
      status: 'CONFIRMED',
      quantityDispatched: 0,
    });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns 422 BUSINESS_RULE_VIOLATED for more than ordered and changes nothing (US-HK-05 AC4)', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 51 });

    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: { code: 'BUSINESS_RULE_VIOLATED', message: 'You can dispatch at most 50 items.' } });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns 422 for more than the rest after a partial delivery', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
    await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 20 });

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 40 });

    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('You can dispatch at most 30 items.');
    expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: OLDER_ID } })).toMatchObject({
      status: 'PARTIALLY_DISPATCHED',
      quantityDispatched: 20,
    });
  });

  it('returns 404 NOT_FOUND for an unknown restock order', async () => {
    const res = await request(app).post(`/restock-orders/${UNKNOWN_ID}/dispatch`).send({ quantity_dispatched: 50 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Restock order ${UNKNOWN_ID} does not exist` } });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns 409 CONFLICT for an order that is already fully dispatched and changes nothing', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
    await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 50 });
    const orderBefore = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: OLDER_ID } });

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/dispatch`).send({ quantity_dispatched: 50 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: `Restock order ${OLDER_ID} is already fully dispatched` } });
    expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: OLDER_ID } })).toEqual(orderBefore);
    // Only the restock.dispatched and transport.requested of the first dispatch
    expect(await prisma.outboxEvent.count()).toBe(2);
  });
});

describe('POST /restock-orders/:restockOrderId/scenarios/delay', () => {
  const delay = { reason: 'Container ship delayed', problem_dimension: 'TIME', delay_days: 5 };

  it('returns 202 with the order, its new expected delivery date and the exception (US-HK-07 AC1)', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    const res = await request(app).post(`/restock-orders/${OLDER_ID}/scenarios/delay`).send(delay);

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({
      restock_order_id: OLDER_ID,
      expected_delivery_date: '2026-12-21T10:00:00.000Z',
      exceptions: [
        {
          restock_order_id: OLDER_ID,
          exception_type: 'DISPATCH_DELAY',
          problem_dimension: 'TIME',
          reason: 'Container ship delayed',
          revised_delivery_date: '2026-12-21T10:00:00.000Z',
        },
      ],
    });
  });

  it('writes exactly one restock.delayed to the outbox (US-HK-07 AC2)', async () => {
    await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

    await request(app).post(`/restock-orders/${OLDER_ID}/scenarios/delay`).send(delay);

    expect(await prisma.outboxEvent.findMany()).toEqual([expect.objectContaining({ eventType: 'restock.delayed', correlationId: OLDER_ID })]);
  });

  it('returns 404 NOT_FOUND for an unknown restock order', async () => {
    const res = await request(app).post(`/restock-orders/${UNKNOWN_ID}/scenarios/delay`).send(delay);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Restock order ${UNKNOWN_ID} does not exist` } });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  describe('a refused delay changes nothing (US-HK-07 AC3)', () => {
    /** Checks that the order still has its first expected date, no exceptions, and that nothing went to the outbox. */
    const expectNothingChanged = async () => {
      const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: OLDER_ID } });
      expect(order.expectedDeliveryDate).toEqual(new Date('2026-12-16T10:00:00Z'));
      expect(await prisma.dispatchException.count()).toBe(0);
      expect(await prisma.outboxEvent.count()).toBe(0);
    };

    const withoutField = (field: keyof typeof delay) => Object.fromEntries(Object.entries(delay).filter(([key]) => key !== field));

    it.each([
      ['delay_days is missing', 'delay_days', withoutField('delay_days')],
      ['delay_days is 0', 'delay_days', { ...delay, delay_days: 0 }],
      ['delay_days is negative (an earlier date)', 'delay_days', { ...delay, delay_days: -3 }],
      ['delay_days is not a whole number', 'delay_days', { ...delay, delay_days: 2.5 }],
      ['delay_days is text', 'delay_days', { ...delay, delay_days: '5' }],
      ['reason is missing', 'reason', withoutField('reason')],
      ['reason is empty', 'reason', { ...delay, reason: '   ' }],
      ['problem_dimension is unknown', 'problem_dimension', { ...delay, problem_dimension: 'WEATHER' }],
    ])('returns 400 VALIDATION_FAILED when %s', async (_case, field, body) => {
      await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

      const res = await request(app).post(`/restock-orders/${OLDER_ID}/scenarios/delay`).send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.message).toContain(field);
      await expectNothingChanged();
    });

    it('explains that a delay can only move the delivery date later', async () => {
      await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');

      const res = await request(app).post(`/restock-orders/${OLDER_ID}/scenarios/delay`).send({ ...delay, delay_days: -3 });

      expect(res.body.error.message).toContain('a delay can only move the delivery date later');
    });

    it('returns 409 CONFLICT for an order that is already fully dispatched', async () => {
      await addOrder(OLDER_ID, '2026-12-02T10:00:00Z');
      await prisma.supplierRestockOrder.update({ where: { restockOrderId: OLDER_ID }, data: { status: 'DISPATCHED', quantityDispatched: 50 } });

      const res = await request(app).post(`/restock-orders/${OLDER_ID}/scenarios/delay`).send(delay);

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: { code: 'CONFLICT', message: `Restock order ${OLDER_ID} is already fully dispatched and cannot be delayed` },
      });
      await expectNothingChanged();
    });
  });
});
