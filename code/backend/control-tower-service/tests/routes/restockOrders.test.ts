/**
 * Integration tests for the /restock-orders routes: restock events in, API response out.
 *
 * Runs against a real SQLite database in `data/test-restock-orders-api.sqlite`.
 *
 * @module tests/routes/restockOrders
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo } from '../helpers/events.js';

createTestDatabase('test-restock-orders-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** Restock events use the restock order id as correlation_id. */
const RESTOCK_ORDER_ID = '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24';

/** Sends a restock event of the test restock order, complete as in products/api-message-design.md, at the given time. */
const sendRestockEvent = (eventType: string, producer: 'WAREHOUSE' | 'HK_EXPORT', occurredAt: string, data: Record<string, unknown>) =>
  handleEvent({
    ...envelope(eventType, { restock_order_id: RESTOCK_ORDER_ID, sku: 'MUG-WHT-330ML-001', ...data }, producer, RESTOCK_ORDER_ID),
    occurred_at: occurredAt,
  });

/** Saves a restock order directly, for the tests about which ones are listed and in what order. */
const saveRestock = (restockOrderId: string, status: 'ORDERED' | 'CONFIRMED' | 'IN_TRANSIT' | 'DELIVERED', expectedDeliveryDate: string | null) =>
  prisma.restockOrder.create({
    data: {
      restockOrderId,
      sku: 'TSH-WHT-M-001',
      quantityOrdered: 200,
      status,
      expectedDeliveryDate: expectedDeliveryDate && new Date(expectedDeliveryDate),
      lastUpdatedAt: new Date('2026-11-26T14:03:00Z'),
    },
  });

/** The restock order ids of a response, in the order they are listed. */
const idsOf = (response: request.Response) => response.body.data.map((restock: { restock_order_id: string }) => restock.restock_order_id);

beforeEach(async () => {
  // Also clears the event log
  await clearOrders(prisma);
  await prisma.restockOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-24 AC6: the restock card gets the open restock orders from GET /restock-orders. */
describe('GET /restock-orders', () => {
  it('US-CT-24 AC6: returns a RestockOverview with SKU, quantity, status, expected date and the delay reason', async () => {
    await sendRestockEvent('restock.ordered', 'WAREHOUSE', '2026-11-26T14:03:00Z', {
      quantity_ordered: 500,
      trigger_type: 'AUTOMATIC',
      requested_delivery_date: '2026-12-10T14:03:00Z',
    });
    await sendRestockEvent('restock.confirmed', 'HK_EXPORT', '2026-11-26T15:03:00Z', {
      quantity_ordered: 500,
      expected_delivery_date: '2026-12-10T12:00:00Z',
    });
    await sendRestockEvent('restock.delayed', 'HK_EXPORT', '2026-11-28T10:00:00Z', exceptionInfo('DISPATCH_DELAY', 'TIME', '2026-12-17T12:00:00Z'));

    const response = await request(app).get('/restock-orders');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        {
          restock_order_id: RESTOCK_ORDER_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity_ordered: 500,
          status: 'CONFIRMED',
          // The revised date of the delay (US-CT-24 AC3)
          expected_delivery_date: '2026-12-17T12:00:00.000Z',
          delay_reason: 'Test: DISPATCH_DELAY',
          last_updated_at: '2026-11-28T10:00:00.000Z',
        },
      ],
      page: 1,
      page_size: 25,
      total: 1,
    });
  });

  it('US-CT-24 AC6: leaves out delivered restock orders', async () => {
    await saveRestock('open', 'IN_TRANSIT', '2026-12-10T12:00:00Z');
    await saveRestock('delivered', 'DELIVERED', '2026-12-08T12:00:00Z');

    const response = await request(app).get('/restock-orders');

    expect(idsOf(response)).toEqual(['open']);
    expect(response.body.total).toBe(1);
  });

  it('lists the earliest expected first, and restock orders without an expected date last', async () => {
    await saveRestock('not-confirmed', 'ORDERED', null);
    await saveRestock('later', 'CONFIRMED', '2026-12-20T12:00:00Z');
    await saveRestock('sooner', 'IN_TRANSIT', '2026-12-10T12:00:00Z');

    expect(idsOf(await request(app).get('/restock-orders'))).toEqual(['sooner', 'later', 'not-confirmed']);
  });

  it('returns the asked page, with the total of all open restock orders', async () => {
    await saveRestock('a', 'CONFIRMED', '2026-12-10T12:00:00Z');
    await saveRestock('b', 'CONFIRMED', '2026-12-11T12:00:00Z');
    await saveRestock('c', 'CONFIRMED', '2026-12-12T12:00:00Z');

    const response = await request(app).get('/restock-orders?page=2&page_size=2');

    expect(response.body).toMatchObject({ page: 2, page_size: 2, total: 3 });
    expect(idsOf(response)).toEqual(['c']);
  });

  it('returns an empty list when there are no open restock orders', async () => {
    expect((await request(app).get('/restock-orders')).body).toEqual({ data: [], page: 1, page_size: 25, total: 0 });
  });

  it('returns 400 for a page that is not a positive whole number', async () => {
    expect((await request(app).get('/restock-orders?page=0')).status).toBe(400);
  });
});
