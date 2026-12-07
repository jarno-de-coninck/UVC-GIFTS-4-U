/**
 * Tests for {@link RestockOrderConsumer} (US-HK-01 AC1 + AC2, US-HK-02 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the order
 * really ends up in the HK database.
 *
 * @module tests/consumers/RestockOrderConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { RestockOrderConsumer, type RestockOrderedMessage } from '../../src/consumers/RestockOrderConsumer.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let prisma: PrismaClient;
let consumer: RestockOrderConsumer;

const restockOrdered = (
  restockOrderId: string,
  triggerType: 'AUTOMATIC' | 'MANUAL' = 'AUTOMATIC',
): RestockOrderedMessage => ({
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  data: { restock_order_id: restockOrderId, sku: 'MUG-001', quantity_ordered: 50, trigger_type: triggerType },
});

beforeAll(async () => {
  createTestDatabase('test-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new RestockOrderConsumer(prisma);
});

beforeEach(async () => {
  await prisma.supplierRestockOrder.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('RestockOrderConsumer', () => {
  it('saves a restock order from the warehouse as CONFIRMED', async () => {
    await consumer.handle(restockOrdered('b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f'));

    const order = await prisma.supplierRestockOrder.findUnique({
      where: { restockOrderId: 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f' },
    });
    expect(order).toMatchObject({ sku: 'MUG-001', quantityOrdered: 50, quantityDispatched: 0, status: 'CONFIRMED' });
  });

  it('saves an AUTOMATIC and a MANUAL restock order the same way', async () => {
    await consumer.handle(restockOrdered('11111111-1111-4111-8111-111111111111', 'AUTOMATIC'));
    await consumer.handle(restockOrdered('22222222-2222-4222-8222-222222222222', 'MANUAL'));

    const orders = await prisma.supplierRestockOrder.findMany({ orderBy: { restockOrderId: 'asc' } });
    expect(orders.map(({ status, sku, quantityOrdered }) => ({ status, sku, quantityOrdered }))).toEqual([
      { status: 'CONFIRMED', sku: 'MUG-001', quantityOrdered: 50 },
      { status: 'CONFIRMED', sku: 'MUG-001', quantityOrdered: 50 },
    ]);
  });

  it('sets the expected delivery date to the order date + 14 days', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-02T10:15:00Z'), doNotFake: ['setImmediate', 'nextTick'] });

    await consumer.handle(restockOrdered('b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f'));

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({
      where: { restockOrderId: 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f' },
    });
    expect(order.createdAt).toEqual(new Date('2026-12-02T10:15:00Z'));
    expect(order.expectedDeliveryDate.getTime() - order.createdAt.getTime()).toBe(14 * DAY_MS);
  });

  it('ignores the same restock order arriving twice', async () => {
    const message = restockOrdered('b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f');

    await consumer.handle(message);
    await expect(consumer.handle(message)).resolves.toBeUndefined();

    expect(await prisma.supplierRestockOrder.count()).toBe(1);
  });
});
