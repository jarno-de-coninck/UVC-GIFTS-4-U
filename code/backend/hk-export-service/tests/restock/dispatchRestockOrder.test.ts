/**
 * Tests for {@link dispatchRestockOrder} (US-HK-04, US-HK-05, US-HK-06 AC2 and US-HK-10 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what ends
 * up in the restock order and in the outbox.
 *
 * @module tests/restock/dispatchRestockOrder
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, failOutboxWrites } from '../helpers/testDatabase.js';
import { fakeConnection } from '../helpers/connection.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { subscribe } from '../../src/lib/live.js';
import { dispatchRestockOrder } from '../../src/restock/dispatchRestockOrder.js';
import { RestockDispatchedEvent, TransportRequestedEvent } from '../../src/messaging/schemas.js';
import { parcelFor } from '../../src/restock/skuDimensions.js';
import { HK_ADDRESS, WAREHOUSE_ADDRESS } from '../../src/restock/transportRequest.js';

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

/** Dispatches the whole test order and reads it back from the database. */
async function dispatchAndRead() {
  await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);
  return prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
}

describe('dispatchRestockOrder', () => {
  it('sets the status to DISPATCHED with the dispatched quantity and time', async () => {
    const before = Date.now();

    await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order).toMatchObject({ status: 'DISPATCHED', quantityDispatched: 50 });
    expect(order.dispatchedAt!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('returns the dispatched order with its exceptions', async () => {
    const result = await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

    expect(result).toMatchObject({
      outcome: 'DISPATCHED',
      order: { restockOrderId: RESTOCK_ORDER_ID, status: 'DISPATCHED', dispatchExceptions: [] },
    });
  });

  it('writes exactly one restock.dispatched to the outbox that matches the event contract', async () => {
    const order = await dispatchAndRead();

    const rows = await prisma.outboxEvent.findMany({ where: { eventType: 'restock.dispatched' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ correlationId: RESTOCK_ORDER_ID, publishedAt: null });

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
        dispatched_at: order.dispatchedAt!.toISOString(),
      },
    });
  });

  it('writes exactly one transport.requested to the outbox that matches the event contract (US-HK-04 AC2)', async () => {
    const order = await dispatchAndRead();

    const rows = await prisma.outboxEvent.findMany({ where: { eventType: 'transport.requested' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ correlationId: RESTOCK_ORDER_ID, publishedAt: null });

    const event = TransportRequestedEvent.parse(JSON.parse(rows[0]!.payload));
    expect(event).toMatchObject({
      event_id: rows[0]!.eventId,
      producer: 'HK_EXPORT',
      data: {
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'RESTOCK_ORDER',
        reference_id: RESTOCK_ORDER_ID,
        origin: HK_ADDRESS,
        destination: WAREHOUSE_ADDRESS,
        is_priority: false,
        requested_pickup_date: order.dispatchedAt!.toISOString(),
      },
    });
    expect(event.data.origin.country).toBe('HK');
    expect(event.data.request_id).not.toBe(event.event_id);
  });

  it('saves transport.requested later than restock.dispatched, so the relay always publishes them in that order (US-HK-10 AC3)', async () => {
    await dispatchAndRead();

    const dispatched = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'restock.dispatched' } });
    const transport = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'transport.requested' } });
    // Strictly later: with the same time, the order would depend on how SQLite happens to read the rows
    expect(transport.createdAt.getTime()).toBeGreaterThan(dispatched.createdAt.getTime());
  });

  it('bases the parcel on the dispatched quantity, not the ordered one (US-HK-05 AC3)', async () => {
    await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);

    const row = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'transport.requested' } });
    expect(JSON.parse(row.payload).data.parcel).toEqual(parcelFor('MUG-WHT-330ML-001', 20));
  });

  it('saves nothing when the SKU has no known weight and volume', async () => {
    await prisma.supplierRestockOrder.update({ where: { restockOrderId: RESTOCK_ORDER_ID }, data: { sku: 'UNKNOWN-SKU' } });

    await expect(dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50)).rejects.toThrow('No weight and volume known for SKU UNKNOWN-SKU');

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order).toMatchObject({ status: 'CONFIRMED', quantityDispatched: 0, dispatchedAt: null });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns NOT_FOUND and writes nothing for an unknown restock order', async () => {
    await expect(dispatchRestockOrder(prisma, UNKNOWN_ID, 50)).resolves.toEqual({ outcome: 'NOT_FOUND' });

    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  describe('a partial delivery (US-HK-05)', () => {
    /** The restock.dispatched events in the outbox, oldest first. */
    const dispatchedEvents = async () =>
      (await prisma.outboxEvent.findMany({ where: { eventType: 'restock.dispatched' }, orderBy: { createdAt: 'asc' } })).map((row) =>
        RestockDispatchedEvent.parse(JSON.parse(row.payload)),
      );

    it('saves the order as PARTIALLY_DISPATCHED with the dispatched quantity (AC1)', async () => {
      const result = await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);

      expect(result).toMatchObject({ outcome: 'DISPATCHED', order: { status: 'PARTIALLY_DISPATCHED', quantityDispatched: 20 } });
    });

    it('publishes the ordered and the dispatched quantity with is_partial true (AC2)', async () => {
      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);

      const [event] = await dispatchedEvents();
      expect(event!.data).toMatchObject({ quantity_ordered: 50, quantity_dispatched: 20, is_partial: true });
    });

    it('publishes a partial delivery with category QUANTITY (US-HK-08 AC3)', async () => {
      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);

      const [event] = await dispatchedEvents();
      expect(event!.data.problem_dimension).toBe('QUANTITY');
    });

    it('publishes a full dispatch without a category, because nothing went wrong (US-HK-08 AC3)', async () => {
      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50);

      // The raw payload, so the test sees that the field is left out, not only empty
      const row = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'restock.dispatched' } });
      expect(JSON.parse(row.payload).data).not.toHaveProperty('problem_dimension');
    });

    it('dispatches the rest later: the order becomes DISPATCHED and the messages describe only the rest', async () => {
      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);
      // Two dispatches in the same millisecond would have the same createdAt
      await new Promise((resolve) => setTimeout(resolve, 5));

      const result = await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 30);

      expect(result).toMatchObject({ outcome: 'DISPATCHED', order: { status: 'DISPATCHED', quantityDispatched: 50 } });
      const [, rest] = await dispatchedEvents();
      expect(rest!.data).toMatchObject({ quantity_ordered: 50, quantity_dispatched: 30, is_partial: false });
      const transports = await prisma.outboxEvent.findMany({ where: { eventType: 'transport.requested' }, orderBy: { createdAt: 'asc' } });
      expect(JSON.parse(transports[1]!.payload).data.parcel).toEqual(parcelFor('MUG-WHT-330ML-001', 30));
    });
  });

  describe('more than is still open (US-HK-05 AC4)', () => {
    it('refuses more than ordered and writes nothing', async () => {
      await expect(dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 51)).resolves.toEqual({ outcome: 'TOO_MANY', open: 50 });

      const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
      expect(order).toMatchObject({ status: 'CONFIRMED', quantityDispatched: 0, dispatchedAt: null });
      expect(await prisma.outboxEvent.count()).toBe(0);
    });

    it('refuses more than the rest after a partial delivery and leaves the order and outbox unchanged', async () => {
      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);
      const orderBefore = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
      const outboxBefore = await prisma.outboxEvent.findMany();

      await expect(dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 31)).resolves.toEqual({ outcome: 'TOO_MANY', open: 30 });

      expect(await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } })).toEqual(orderBefore);
      expect(await prisma.outboxEvent.findMany()).toEqual(outboxBefore);
    });
  });

  it('refuses an order that is already fully dispatched and leaves the order and outbox unchanged (US-HK-04 AC3)', async () => {
    const first = await dispatchAndRead();
    const outboxBefore = await prisma.outboxEvent.findMany();

    await expect(dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 50)).resolves.toEqual({ outcome: 'ALREADY_DISPATCHED' });

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
    expect(order).toEqual(first);
    expect(await prisma.outboxEvent.findMany()).toEqual(outboxBefore);
  });

  describe('one transaction with the outbox (US-HK-10 AC1)', () => {
    it('rolls back the dispatch and restock.dispatched when writing transport.requested to the outbox fails', async () => {
      // The last of the three writes fails, so the update and the first event were already done
      const restore = await failOutboxWrites(prisma, 'transport.requested');

      try {
        // Prisma replaces the trigger's message with its own, but names the call that failed
        await expect(dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20)).rejects.toThrow('outboxEvent.create()');
      } finally {
        await restore();
      }

      const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: RESTOCK_ORDER_ID } });
      expect(order).toMatchObject({ status: 'CONFIRMED', quantityDispatched: 0, dispatchedAt: null });
      expect(await prisma.outboxEvent.count()).toBe(0);
    });
  });

  describe('live updates (US-HK-06 AC2)', () => {
    it('tells every open table that the status changed', async () => {
      const table = fakeConnection();
      subscribe(table.res);

      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 20);

      expect(table.write).toHaveBeenCalledWith('data: restock-orders-changed\n\n');
      table.close();
    });

    it('tells the tables nothing when the dispatch is refused', async () => {
      const table = fakeConnection();
      subscribe(table.res);

      await dispatchRestockOrder(prisma, RESTOCK_ORDER_ID, 51);

      expect(table.write).not.toHaveBeenCalled();
      table.close();
    });
  });
});
