/**
 * Tests for the HK database schema (US-HK-13 AC1).
 *
 * Runs the real migrations on a fresh SQLite file, so these tests prove the
 * migrations create the tables from the HK ERD.
 *
 * @module tests/lib/prisma
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

const RESTOCK_ORDER_ID = 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f';

const restockOrder = {
  restockOrderId: RESTOCK_ORDER_ID,
  sku: 'MUG-WHT-330ML-001',
  quantityOrdered: 50,
  expectedDeliveryDate: new Date('2026-12-16T00:00:00Z'),
};

beforeAll(async () => {
  createTestDatabase('test-prisma');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.dispatchException.deleteMany();
  await prisma.supplierRestockOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HK database schema', () => {
  it('creates the three tables from the HK ERD', async () => {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'`;

    expect(tables.map((table) => table.name).sort()).toEqual([
      'dispatch_exception',
      'outbox_event',
      'supplier_restock_order',
    ]);
  });

  it('stores a restock order as confirmed with nothing dispatched yet', async () => {
    const order = await prisma.supplierRestockOrder.create({ data: restockOrder });

    expect(order.status).toBe('CONFIRMED');
    expect(order.quantityDispatched).toBe(0);
    expect(order.dispatchedAt).toBeNull();
  });

  it('stores dispatch exceptions for a restock order', async () => {
    await prisma.supplierRestockOrder.create({ data: restockOrder });
    await prisma.dispatchException.create({
      data: {
        restockOrderId: RESTOCK_ORDER_ID,
        problemDimension: 'TIME',
        reason: 'Container ship delayed',
        revisedDeliveryDate: new Date('2026-12-23T00:00:00Z'),
      },
    });

    const order = await prisma.supplierRestockOrder.findUnique({
      where: { restockOrderId: RESTOCK_ORDER_ID },
      include: { dispatchExceptions: true },
    });

    expect(order?.dispatchExceptions).toHaveLength(1);
    expect(order?.dispatchExceptions[0]?.exceptionType).toBe('DISPATCH_DELAY');
  });

  it('rejects the same restock order twice', async () => {
    await prisma.supplierRestockOrder.create({ data: restockOrder });

    await expect(prisma.supplierRestockOrder.create({ data: restockOrder })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('rejects an exception for a restock order that does not exist', async () => {
    await expect(
      prisma.dispatchException.create({
        data: {
          restockOrderId: 'does-not-exist',
          problemDimension: 'TIME',
          reason: 'Container ship delayed',
          revisedDeliveryDate: new Date('2026-12-23T00:00:00Z'),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('stores an outbox event', async () => {
    await prisma.outboxEvent.create({
      data: {
        eventType: 'restock.confirmed',
        correlationId: RESTOCK_ORDER_ID,
        payload: JSON.stringify({ quantity_ordered: 50 }),
      },
    });

    const event = await prisma.outboxEvent.findFirst();

    expect(event?.publishedAt).toBeNull();
  });
});
