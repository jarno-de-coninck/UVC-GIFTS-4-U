/**
 * Tests for {@link delayRestockOrder} (US-HK-07 AC1, AC2 and AC3, US-HK-06 AC2, US-HK-10 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what ends
 * up in the restock order, its exceptions and the outbox.
 *
 * @module tests/restock/delayRestockOrder
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, failOutboxWrites } from '../helpers/testDatabase.js';
import { fakeConnection } from '../helpers/connection.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { subscribe } from '../../src/lib/live.js';
import { delayRestockOrder } from '../../src/restock/delayRestockOrder.js';
import { RestockDelayedEvent } from '../../src/messaging/schemas.js';

const RESTOCK_ORDER_ID = '11111111-1111-4111-8111-111111111111';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';
const DELAY = { reason: 'Container ship delayed', problemDimension: 'TIME', delayDays: 5 } as const;

let prisma: PrismaClient;

beforeAll(async () => {
  createTestDatabase('test-delay-restock-order');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.dispatchException.deleteMany();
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

describe('delayRestockOrder', () => {
  it('saves a DISPATCH_DELAY exception with the reason and the revised delivery date (AC1)', async () => {
    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);

    const exceptions = await prisma.dispatchException.findMany({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(exceptions).toEqual([
      expect.objectContaining({
        exceptionType: 'DISPATCH_DELAY',
        problemDimension: 'TIME',
        reason: 'Container ship delayed',
        revisedDeliveryDate: new Date('2026-12-21T10:00:00Z'),
      }),
    ]);
  });

  it('moves the expected delivery date of the order to the revised date', async () => {
    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order.expectedDeliveryDate).toEqual(new Date('2026-12-21T10:00:00Z'));
  });

  it('returns the delayed order with its new exception', async () => {
    const result = await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);

    expect(result).toMatchObject({
      outcome: 'DELAYED',
      order: { restockOrderId: RESTOCK_ORDER_ID, dispatchExceptions: [expect.objectContaining({ reason: 'Container ship delayed' })] },
    });
  });

  it('writes exactly one restock.delayed to the outbox that matches the event contract (AC2)', async () => {
    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventType: 'restock.delayed', correlationId: RESTOCK_ORDER_ID, publishedAt: null });

    const event = RestockDelayedEvent.parse(JSON.parse(rows[0]!.payload));
    expect(event).toMatchObject({
      event_id: rows[0]!.eventId,
      producer: 'HK_EXPORT',
      data: {
        restock_order_id: RESTOCK_ORDER_ID,
        sku: 'MUG-WHT-330ML-001',
        exception: {
          exception_type: 'DISPATCH_DELAY',
          problem_dimension: 'TIME',
          reason: 'Container ship delayed',
          revised_date: '2026-12-21T10:00:00.000Z',
        },
      },
    });
  });

  it('adds a second delay to the date of the first one', async () => {
    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);
    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, { ...DELAY, delayDays: 3 });

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order.expectedDeliveryDate).toEqual(new Date('2026-12-24T10:00:00Z'));
    expect(await prisma.dispatchException.count()).toBe(2);
  });

  it('returns NOT_FOUND and writes nothing for an unknown restock order', async () => {
    await expect(delayRestockOrder(prisma, UNKNOWN_ID, DELAY)).resolves.toEqual({ outcome: 'NOT_FOUND' });

    expect(await prisma.dispatchException.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('tells every open table that the expected delivery date changed (US-HK-06 AC2)', async () => {
    const table = fakeConnection();
    subscribe(table.res);

    await delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY);

    expect(table.write).toHaveBeenCalledWith('data: restock-orders-changed\n\n');
    table.close();
  });

  it('rolls back the exception and the new date when writing restock.delayed to the outbox fails (US-HK-10 AC1)', async () => {
    const before = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    const table = fakeConnection();
    subscribe(table.res);
    // The outbox row is the last write, so the exception and the update were already done
    const restore = await failOutboxWrites(prisma, 'restock.delayed');

    try {
      // Prisma replaces the trigger's message with its own, but names the call that failed
      await expect(delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } })).toEqual(before);
    expect(await prisma.dispatchException.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
    expect(table.write).not.toHaveBeenCalled();
    table.close();
  });

  describe('an order that has left HK (US-HK-07 AC3)', () => {
    /** Gives the test order a dispatch status, with 20 or all 50 items sent. */
    const setStatus = (status: 'PARTIALLY_DISPATCHED' | 'DISPATCHED') =>
      prisma.supplierRestockOrder.update({
        where: { restockOrderId: RESTOCK_ORDER_ID },
        data: { status, quantityDispatched: status === 'DISPATCHED' ? 50 : 20, dispatchedAt: new Date('2026-12-05T10:00:00Z') },
      });

    it('refuses to delay a fully DISPATCHED order and writes nothing', async () => {
      const before = await setStatus('DISPATCHED');
      const table = fakeConnection();
      subscribe(table.res);

      await expect(delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY)).resolves.toEqual({ outcome: 'ALREADY_DISPATCHED' });

      expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } })).toEqual(before);
      expect(await prisma.dispatchException.count()).toBe(0);
      expect(await prisma.outboxEvent.count()).toBe(0);
      expect(table.write).not.toHaveBeenCalled();
      table.close();
    });

    it('still delays a PARTIALLY_DISPATCHED order, because the rest has not left yet', async () => {
      await setStatus('PARTIALLY_DISPATCHED');

      await expect(delayRestockOrder(prisma, RESTOCK_ORDER_ID, DELAY)).resolves.toMatchObject({ outcome: 'DELAYED' });
    });
  });
});
