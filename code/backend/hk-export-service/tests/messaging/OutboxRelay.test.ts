/**
 * Tests for {@link OutboxRelay} (US-HK-02 AC2, US-HK-03 AC1 + AC2, US-HK-09 AC1, US-HK-10 AC2 + AC3).
 *
 * Uses a real, migrated SQLite test database and a fake sender, so the tests
 * prove which outbox rows are published and marked, without RabbitMQ.
 *
 * @module tests/messaging/OutboxRelay
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { DEFAULT_INTERVAL_MS, OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { RestockOrderConsumer } from '../../src/consumers/RestockOrderConsumer.js';
import { createRestockOrdersRouter } from '../../src/routes/restockOrders.js';
import { restockConfirmed, restockOrdered } from './fixtures.js';

let prisma: PrismaClient;
let sender: { send: jest.Mock<MessageSender['send']> };
let relay: OutboxRelay;
let errorLog: jest.SpiedFunction<typeof console.error>;

/** Puts an event in the outbox the way HK does, with a given creation time. */
const addToOutbox = async (event: ReturnType<typeof restockConfirmed>, createdAt = new Date()) => {
  await prisma.outboxEvent.create({
    data: {
      eventId: event.event_id,
      eventType: event.event_type,
      correlationId: event.correlation_id,
      payload: JSON.stringify(event),
      createdAt,
    },
  });
};

const unpublished = () => prisma.outboxEvent.count({ where: { publishedAt: null } });

const brokerDown = () => {
  sender.send.mockRejectedValue(new Error('No open RabbitMQ channel'));
};

beforeAll(async () => {
  createTestDatabase('test-outbox-relay');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.dispatchException.deleteMany();
  await prisma.supplierRestockOrder.deleteMany();
  sender = { send: jest.fn<MessageSender['send']>(async () => {}) };
  relay = new OutboxRelay(prisma, new EventPublisher(sender));
  jest.spyOn(console, 'log').mockImplementation(() => {});
  errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  relay.stop();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('OutboxRelay', () => {
  it('publishes an unpublished event on gifts4u.events with its event_type as routing key', async () => {
    await addToOutbox(restockConfirmed());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'restock.confirmed', restockConfirmed());
  });

  it('marks a published event with published_at', async () => {
    await addToOutbox(restockConfirmed());

    await relay.runOnce();

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId: restockConfirmed().event_id } });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('does not publish an event again in the next round', async () => {
    await addToOutbox(restockConfirmed());

    await relay.runOnce();
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('publishes the oldest event first', async () => {
    const newer = { ...restockConfirmed(), event_id: '22222222-2222-4222-8222-222222222222' };
    const older = { ...restockConfirmed(), event_id: '11111111-1111-4111-8111-111111111111' };
    await addToOutbox(newer, new Date('2026-12-02T10:00:01Z'));
    await addToOutbox(older, new Date('2026-12-02T10:00:00Z'));

    await relay.runOnce();

    expect(sender.send.mock.calls.map(([, , event]) => event.event_id)).toEqual([older.event_id, newer.event_id]);
  });
});

describe('OutboxRelay while RabbitMQ is down', () => {
  it('leaves the event unpublished in the outbox', async () => {
    brokerDown();
    await addToOutbox(restockConfirmed());

    await expect(relay.runOnce()).resolves.toBe(0);

    expect(await unpublished()).toBe(1);
  });

  it('publishes the event in a later round once RabbitMQ is back', async () => {
    brokerDown();
    await addToOutbox(restockConfirmed());
    await relay.runOnce();

    sender.send.mockReset().mockResolvedValue(undefined);
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(0);
  });

  it('does not mark the event as published when the connection drops before RabbitMQ confirms it', async () => {
    sender.send.mockRejectedValue(new Error('channel closed'));
    await addToOutbox(restockConfirmed());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(1);
  });

  it('logs only the first failed round', async () => {
    brokerDown();
    await addToOutbox(restockConfirmed());

    await relay.runOnce();
    await relay.runOnce();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain('No open RabbitMQ channel');
  });
});

describe('OutboxRelay with an event that breaks the contract', () => {
  it('does not publish it and leaves it in the outbox', async () => {
    const event = restockConfirmed();
    event.data.quantity_ordered = 0;
    await addToOutbox(event);

    await relay.runOnce();

    expect(sender.send).not.toHaveBeenCalled();
    expect(await unpublished()).toBe(1);
  });

  it('still publishes the valid events after it', async () => {
    const invalid = restockConfirmed();
    invalid.data.quantity_ordered = 0;
    const valid = { ...restockConfirmed(), event_id: '33333333-3333-4333-8333-333333333333' };
    await addToOutbox(invalid, new Date('2026-12-02T10:00:00Z'));
    await addToOutbox(valid, new Date('2026-12-02T10:00:01Z'));

    await expect(relay.runOnce()).resolves.toBe(1);

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'restock.confirmed', valid);
  });
});

describe('OutboxRelay with RestockOrderConsumer', () => {
  it('publishes exactly one restock.confirmed for a consumed restock order', async () => {
    const consumer = new RestockOrderConsumer(prisma);
    const ordered = restockOrdered();

    await consumer.handle(ordered);
    await relay.runOnce();
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    const [, routingKey, event] = sender.send.mock.calls[0]!;
    expect(routingKey).toBe('restock.confirmed');
    expect(event).toMatchObject({
      producer: 'HK_EXPORT',
      correlation_id: ordered.data.restock_order_id,
      causation_id: ordered.event_id,
      data: { restock_order_id: ordered.data.restock_order_id, sku: 'MUG-WHT-330ML-001', quantity_ordered: 50 },
    });
    expect(await unpublished()).toBe(0);
  });
});

describe('OutboxRelay batch size', () => {
  it('publishes at most batchSize events per round and the rest in the next round', async () => {
    for (const eventId of ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']) {
      await addToOutbox({ ...restockConfirmed(), event_id: eventId });
    }
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 1000, 2);

    await expect(relay.runOnce()).resolves.toBe(2);
    await expect(relay.runOnce()).resolves.toBe(1);
  });
});

describe('Confirming restock orders with the default relay settings (US-HK-03)', () => {
  const FIVE_SECONDS = 5000;

  /** A restock.ordered for a new restock order, so every message is its own order. */
  const newRestockOrdered = () => {
    const event = restockOrdered();
    const restockOrderId = randomUUID();
    return { ...event, event_id: randomUUID(), correlation_id: restockOrderId, data: { ...event.data, restock_order_id: restockOrderId } };
  };

  /** Receives `count` restock orders at once and returns how long it took until every confirmation was published. */
  const timeUntilAllConfirmed = async (count: number): Promise<number> => {
    const consumer = new RestockOrderConsumer(prisma);
    const started = Date.now();
    relay.start();

    await Promise.all(Array.from({ length: count }, () => consumer.handle(newRestockOrdered())));
    while (sender.send.mock.calls.length < count && Date.now() - started < FIVE_SECONDS * 2) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return Date.now() - started;
  };

  it('publishes restock.confirmed within 5 seconds for one restock order', async () => {
    const elapsed = await timeUntilAllConfirmed(1);

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(elapsed).toBeLessThan(FIVE_SECONDS);
  }, FIVE_SECONDS * 3);

  it('publishes all 50 confirmations within 5 seconds when 50 restock orders arrive at once', async () => {
    const elapsed = await timeUntilAllConfirmed(50);

    expect(sender.send).toHaveBeenCalledTimes(50);
    expect(sender.send.mock.calls.every(([, routingKey]) => routingKey === 'restock.confirmed')).toBe(true);
    expect(elapsed).toBeLessThan(FIVE_SECONDS);
  }, FIVE_SECONDS * 3);
});

describe('Publishing a scenario with the default relay settings (US-HK-09)', () => {
  const TWO_SECONDS = 2000;
  const RESTOCK_ORDER_ID = '11111111-1111-4111-8111-111111111111';

  it('keeps the default relay interval at 500 ms or less, so even after a skipped round a scenario waits about 1 second', () => {
    expect(DEFAULT_INTERVAL_MS).toBeLessThanOrEqual(500);
  });

  it('publishes restock.delayed within 2 seconds after the delay button is clicked (AC1)', async () => {
    await prisma.supplierRestockOrder.create({
      data: {
        restockOrderId: RESTOCK_ORDER_ID,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 50,
        expectedDeliveryDate: new Date('2026-12-16T10:00:00Z'),
      },
    });
    // express.json() as in app.ts, so the POST body is parsed
    const app = express().use(express.json()).use(createRestockOrdersRouter(prisma));
    relay.start();
    const started = Date.now();

    await request(app)
      .post(`/restock-orders/${RESTOCK_ORDER_ID}/scenarios/delay`)
      .send({ reason: 'Container ship delayed', problem_dimension: 'TIME', delay_days: 5 })
      .expect(202);
    while (sender.send.mock.calls.length === 0 && Date.now() - started < TWO_SECONDS * 2) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const elapsed = Date.now() - started;

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(sender.send.mock.calls[0]![1]).toBe('restock.delayed');
    expect(elapsed).toBeLessThan(TWO_SECONDS);
  }, TWO_SECONDS * 4);
});

describe('Dispatching and delaying while RabbitMQ is down (US-HK-10)', () => {
  const RESTOCK_ORDER_ID = '11111111-1111-4111-8111-111111111111';
  // express.json() as in app.ts, so the POST body is parsed
  const app = () => express().use(express.json()).use(createRestockOrdersRouter(prisma));

  /** Dispatches 20 of the 50 items and then delays the rest through the API, while RabbitMQ is down. */
  const dispatchAndDelayWhileDown = async () => {
    await prisma.supplierRestockOrder.create({
      data: {
        restockOrderId: RESTOCK_ORDER_ID,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 50,
        expectedDeliveryDate: new Date('2026-12-16T10:00:00Z'),
      },
    });
    brokerDown();

    const dispatch = await request(app()).post(`/restock-orders/${RESTOCK_ORDER_ID}/dispatch`).send({ quantity_dispatched: 20 });
    // So restock.delayed gets a later createdAt than the two dispatch events
    await new Promise((resolve) => setTimeout(resolve, 5));
    const delay = await request(app())
      .post(`/restock-orders/${RESTOCK_ORDER_ID}/scenarios/delay`)
      .send({ reason: 'Container ship delayed', problem_dimension: 'TIME', delay_days: 5 });
    await relay.runOnce();
    return { dispatch, delay };
  };

  it('still dispatches and delays, because the API only writes to the database (AC2)', async () => {
    const { dispatch, delay } = await dispatchAndDelayWhileDown();

    expect(dispatch.status).toBe(200);
    expect(delay.status).toBe(202);
    const list = await request(app()).get('/restock-orders').expect(200);
    expect(list.body.data[0]).toMatchObject({ status: 'PARTIALLY_DISPATCHED', expected_delivery_date: '2026-12-21T10:00:00.000Z' });
  });

  it('keeps restock.dispatched, transport.requested and restock.delayed pending (AC2)', async () => {
    await dispatchAndDelayWhileDown();

    const rows = await prisma.outboxEvent.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => [row.eventType, row.publishedAt])).toEqual([
      ['restock.dispatched', null],
      ['transport.requested', null],
      ['restock.delayed', null],
    ]);
  });

  it('publishes them in the order they were created and marks them sent once RabbitMQ is back (AC3)', async () => {
    await dispatchAndDelayWhileDown();

    sender.send.mockReset().mockResolvedValue(undefined);
    await expect(relay.runOnce()).resolves.toBe(3);

    expect(sender.send.mock.calls.map(([, routingKey]) => routingKey)).toEqual(['restock.dispatched', 'transport.requested', 'restock.delayed']);
    expect(await unpublished()).toBe(0);
  });
});

describe('OutboxRelay.start', () => {
  it('publishes waiting events in the background', async () => {
    await addToOutbox(restockConfirmed());
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 10);

    relay.start();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(0);
  });
});
