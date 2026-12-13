/**
 * Tests for {@link RestockOrderConsumer} (US-HK-01 AC1 + AC2 + AC3, US-HK-02 AC1 + AC2, US-HK-06 AC2, US-HK-11 AC2).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the order
 * really ends up in the HK database.
 *
 * @module tests/consumers/RestockOrderConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { RestockOrderConsumer } from '../../src/consumers/RestockOrderConsumer.js';
import { subscribe } from '../../src/lib/live.js';
import { consume } from '../../src/messaging/consume.js';
import { RestockConfirmedEvent } from '../../src/messaging/schemas.js';
import { fakeConnection } from '../helpers/connection.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';
import { restockOrdered as validRestockOrdered } from '../messaging/fixtures.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const EVENT_ID = '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11';

let prisma: PrismaClient;
let consumer: RestockOrderConsumer;

/** A valid restock.ordered for the given order; MANUAL orders get the required action_id. */
const restockOrdered = (restockOrderId: string, triggerType: 'AUTOMATIC' | 'MANUAL' = 'AUTOMATIC') => {
  const event = validRestockOrdered();
  return {
    ...event,
    correlation_id: restockOrderId,
    data: {
      ...event.data,
      restock_order_id: restockOrderId,
      trigger_type: triggerType,
      ...(triggerType === 'MANUAL' && { action_id: '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10' }),
    },
  };
};

beforeAll(async () => {
  createTestDatabase('test-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new RestockOrderConsumer(prisma);
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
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
    expect(order).toMatchObject({ sku: 'MUG-WHT-330ML-001', quantityOrdered: 50, quantityDispatched: 0, status: 'CONFIRMED' });
  });

  it('saves an AUTOMATIC and a MANUAL restock order the same way', async () => {
    await consumer.handle(restockOrdered('11111111-1111-4111-8111-111111111111', 'AUTOMATIC'));
    await consumer.handle(restockOrdered('22222222-2222-4222-8222-222222222222', 'MANUAL'));

    const orders = await prisma.supplierRestockOrder.findMany({ orderBy: { restockOrderId: 'asc' } });
    expect(orders.map(({ status, sku, quantityOrdered }) => ({ status, sku, quantityOrdered }))).toEqual([
      { status: 'CONFIRMED', sku: 'MUG-WHT-330ML-001', quantityOrdered: 50 },
      { status: 'CONFIRMED', sku: 'MUG-WHT-330ML-001', quantityOrdered: 50 },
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

  it('tells every open table that a restock order was saved (US-HK-06 AC2)', async () => {
    const table = fakeConnection();
    subscribe(table.res);

    await consumer.handle(restockOrdered('b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f'));

    expect(table.write).toHaveBeenCalledWith('data: restock-orders-changed\n\n');
    table.close();
  });

  it('does not tell the tables anything about a duplicate', async () => {
    const message = restockOrdered('b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f');
    await consumer.handle(message);
    const table = fakeConnection();
    subscribe(table.res);

    await consumer.handle(message);

    expect(table.write).not.toHaveBeenCalled();
    table.close();
  });
});

describe('RestockOrderConsumer outbox', () => {
  const ORDER_ID = 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f';

  it('writes exactly one restock.confirmed to the outbox for a saved order', async () => {
    await consumer.handle(restockOrdered(ORDER_ID));

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventType: 'restock.confirmed', correlationId: ORDER_ID, publishedAt: null });
  });

  it('writes an event that matches the restock.confirmed contract', async () => {
    await consumer.handle(restockOrdered(ORDER_ID));

    const row = await prisma.outboxEvent.findFirstOrThrow();
    const event = RestockConfirmedEvent.parse(JSON.parse(row.payload));
    expect(event.event_id).toBe(row.eventId);
  });

  it('puts the restock_order_id, SKU, quantity and expected delivery date of the order in the event', async () => {
    await consumer.handle(restockOrdered(ORDER_ID));

    const order = await prisma.supplierRestockOrder.findUniqueOrThrow({ where: { restockOrderId: ORDER_ID } });
    const row = await prisma.outboxEvent.findFirstOrThrow();
    expect(JSON.parse(row.payload)).toMatchObject({
      correlation_id: ORDER_ID,
      causation_id: EVENT_ID,
      data: {
        restock_order_id: ORDER_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 50,
        expected_delivery_date: order.expectedDeliveryDate.toISOString(),
      },
    });
  });

  it('does not write a second event when the same order arrives twice', async () => {
    const message = restockOrdered(ORDER_ID);

    await consumer.handle(message);
    await consumer.handle(message);

    expect(await prisma.outboxEvent.count()).toBe(1);
  });
});

describe('RestockOrderConsumer with an invalid restock order', () => {
  const ORDER_ID = 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f';
  const withData = (data: Record<string, unknown>) => {
    const event = restockOrdered(ORDER_ID);
    return { ...event, data: { ...event.data, ...data } };
  };
  const withoutSku = () => {
    const event = restockOrdered(ORDER_ID);
    const data: Record<string, unknown> = { ...event.data };
    delete data.sku;
    return { ...event, data };
  };

  let errorLog: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['without a sku', withoutSku()],
    ['with a quantity of 0', withData({ quantity_ordered: 0 })],
    ['with a negative quantity', withData({ quantity_ordered: -5 })],
    ['that is MANUAL without an action_id', withData({ trigger_type: 'MANUAL' })],
  ])('does not save an order %s', async (_case, message) => {
    await consumer.handle(message);

    expect(await prisma.supplierRestockOrder.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('logs the event_id, the restock_order_id and the wrong field', async () => {
    await consumer.handle(withData({ quantity_ordered: 0 }));

    const logged = String(errorLog.mock.calls[0]?.[0]);
    expect(logged).toContain(EVENT_ID);
    expect(logged).toContain(ORDER_ID);
    expect(logged).toContain('data.quantity_ordered');
  });

  it('resolves, so the message is acked instead of redelivered', async () => {
    await expect(consumer.handle(withoutSku())).resolves.toBeUndefined();
  });

  it('does not crash on something that is not a restock order at all', async () => {
    await expect(consumer.handle('hello')).resolves.toBeUndefined();

    expect(String(errorLog.mock.calls[0]?.[0])).toContain('event_id unknown, restock_order_id unknown');
  });
});

describe('RestockOrderConsumer behind the queue (US-HK-11 AC2)', () => {
  const ORDER_ID = 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f';
  const body = () => JSON.stringify(restockOrdered(ORDER_ID));
  let fake: ReturnType<typeof fakeChannel>;

  beforeEach(async () => {
    fake = fakeChannel();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // No wait before a requeue: the test delivers the redelivery itself
    await consume(fake.connection, 'hk-export.restock-orders', (message) => consumer.handle(message), 0);
  });

  it('saves the order and its confirmation exactly once when saving fails once and the redelivery succeeds', async () => {
    // The database is briefly unavailable before the commit
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));

    const first = message(body());
    await fake.deliver(first);
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.nack).toHaveBeenCalledWith(first, false, true);
    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.supplierRestockOrder.count()).toBe(1);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });

  it('ignores a redelivered order that was already saved before a crash', async () => {
    await fake.deliver(message(body()));

    // HK crashed after the commit but before the ack, so RabbitMQ delivers it again
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.supplierRestockOrder.count()).toBe(1);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });

  it('still acks and drops an invalid order instead of requeueing it', async () => {
    const event = restockOrdered(ORDER_ID);
    const invalid = message(JSON.stringify({ ...event, data: { ...event.data, quantity_ordered: 0 } }));

    await fake.deliver(invalid);

    expect(fake.channel.ack).toHaveBeenCalledWith(invalid);
    expect(fake.channel.nack).not.toHaveBeenCalled();
    expect(await prisma.supplierRestockOrder.count()).toBe(0);
  });
});
