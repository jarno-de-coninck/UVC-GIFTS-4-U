/**
 * Tests for {@link dispatchRestockOrder} (US-HK-04 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what ends
 * up in the restock order and in the outbox.
 *
 * @module tests/restock/dispatchRestockOrder
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { dispatchRestockOrder } from '../../src/restock/dispatchRestockOrder.js';
import { RestockDispatchedEvent } from '../../src/messaging/schemas.js';

const RESTOCK_ORDER_ID = '11111111-1111-4111-8111-111111111111';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

let prisma: PrismaClient;

beforeAll(async () => {
  createTestDatabase('test-dispatch-restock-order');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.supplierRestockOrder.deleteMany();
  await prisma.supplierRestockOrder.create({
    data: {
      restockOrderId: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantityOrdered: 50,
      expectedDeliveryDate: new Date('2026-12-16T10:00:00Z'),
    },
  });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('dispatchRestockOrder', () => {
  it('sets the status to DISPATCHED with the dispatched quantity and time', async () => {
    const before = Date.now();

    await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order).toMatchObject({ status: 'DISPATCHED', quantityDispatched: 50 });
    expect(order.dispatchedAt!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('returns the dispatched order with its exceptions', async () => {
    const order = await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

    expect(order).toMatchObject({ restockOrderId: RESTOCK_ORDER_ID, status: 'DISPATCHED', dispatchExceptions: [] });
  });

  it('writes exactly one restock.dispatched to the outbox that matches the event contract', async () => {
    const order = await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventType: 'restock.dispatched', correlationId: RESTOCK_ORDER_ID, publishedAt: null });

    const event = RestockDispatchedEvent.parse(JSON.parse(rows[0]!.payload));
    expect(event).toMatchObject({
      event_id: rows[0]!.eventId,
      producer: 'HK_EXPORT',
      data: {
        restock_order_id: RESTOCK_ORDER_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 50,
        quantity_dispatched: 50,
        is_partial: false,
        dispatched_at: order!.dispatchedAt!.toISOString(),
      },
    });
  });

  it('returns null and writes nothing for an unknown restock order', async () => {
    await expect(dispatchRestockOrder(prisma, UNKNOWN_ID, 50)).resolves.toBeNull();

    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});
