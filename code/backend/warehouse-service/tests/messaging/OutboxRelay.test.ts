import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay, enqueueOutboxEvent } from '../../src/messaging/OutboxRelay.js';
import type { WarehouseEvent } from '../../src/messaging/schemas.js';

function makeStockLevelChangedEvent(delta: number, overrides: Partial<WarehouseEvent> = {}): WarehouseEvent {
  return {
    event_id: randomUUID(),
    event_type: 'stock.level_changed',
    event_version: 1,
    occurred_at: '2026-12-09T12:00:00Z',
    producer: 'WAREHOUSE',
    correlation_id: randomUUID(),
    data: {
      sku: 'MUG-WHT-330ML-001',
      product_name: 'Mug',
      quantity_on_hand: 200 + delta,
      quantity_reserved: 0,
      quantity_available: 200 + delta,
      reorder_point: 100,
      physical_store_stock: 30,
      quantity_delta: delta,
    },
    ...overrides,
  } as WarehouseEvent;
}

describe('OutboxRelay', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    createTestDatabase('test-outbox-relay');
    const prismaMod = await import('../../src/lib/prisma.js');
    prisma = prismaMod.prisma;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('AC2: keeps outbox events pending when RabbitMQ is down and logs once per outage', async () => {
    const event = makeStockLevelChangedEvent(-5);
    await enqueueOutboxEvent(prisma, event);

    const sender: MessageSender = {
      send: jest.fn(async () => {
        throw new Error('No open RabbitMQ channel');
      }),
    };
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    expect(await relay.runOnce()).toBe(0);
    expect(await relay.runOnce()).toBe(0);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].publishedAt).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it('AC3: publishes pending events in order and marks them published once RabbitMQ recovers', async () => {
    const first = makeStockLevelChangedEvent(-1);
    const second = makeStockLevelChangedEvent(-2);
    const third = makeStockLevelChangedEvent(-3);

    await prisma.outboxEvent.create({
      data: {
        eventId: first.event_id,
        eventType: first.event_type,
        correlationId: first.correlation_id,
        payload: JSON.stringify(first),
        createdAt: new Date('2026-12-09T12:00:01Z'),
      },
    });
    await prisma.outboxEvent.create({
      data: {
        eventId: second.event_id,
        eventType: second.event_type,
        correlationId: second.correlation_id,
        payload: JSON.stringify(second),
        createdAt: new Date('2026-12-09T12:00:02Z'),
      },
    });
    await prisma.outboxEvent.create({
      data: {
        eventId: third.event_id,
        eventType: third.event_type,
        correlationId: third.correlation_id,
        payload: JSON.stringify(third),
        createdAt: new Date('2026-12-09T12:00:03Z'),
      },
    });

    let brokerUp = false;
    const sentIds: string[] = [];
    const sender: MessageSender = {
      send: jest.fn(async (_exchange: string, _routingKey: string, message: WarehouseEvent) => {
        if (!brokerUp) throw new Error('broker down');
        sentIds.push(message.event_id);
      }),
    };
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    expect(await relay.runOnce()).toBe(0);

    brokerUp = true;
    expect(await relay.runOnce()).toBe(3);
    expect(sentIds).toEqual([first.event_id, second.event_id, third.event_id]);

    const unpublished = await prisma.outboxEvent.count({ where: { publishedAt: null } });
    expect(unpublished).toBe(0);
    errorSpy.mockRestore();
  });

  it('publishes 50 queued events in a single round within 5 seconds', async () => {
    for (let i = 1; i <= 50; i++) {
      await enqueueOutboxEvent(prisma, makeStockLevelChangedEvent(-i));
    }

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    const start = Date.now();
    const count = await relay.runOnce();
    const elapsedMs = Date.now() - start;

    expect(count).toBe(50);
    expect(elapsedMs).toBeLessThan(5000);
    expect(await prisma.outboxEvent.count({ where: { publishedAt: null } })).toBe(0);
  });

  it('leaves invalid contract events pending without blocking valid ones', async () => {
    const badId = randomUUID();
    const good = makeStockLevelChangedEvent(10);

    await prisma.outboxEvent.create({
      data: {
        eventId: badId,
        eventType: 'stock.level_changed',
        correlationId: randomUUID(),
        payload: JSON.stringify({ event_id: badId, event_type: 'stock.level_changed' }),
        createdAt: new Date('2026-12-09T12:00:01Z'),
      },
    });
    await prisma.outboxEvent.create({
      data: {
        eventId: good.event_id,
        eventType: good.event_type,
        correlationId: good.correlation_id,
        payload: JSON.stringify(good),
        createdAt: new Date('2026-12-09T12:00:02Z'),
      },
    });

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledTimes(1);

    const remaining = await prisma.outboxEvent.findMany({ where: { publishedAt: null } });
    expect(remaining).toHaveLength(1);
    expect(remaining[0].eventId).toBe(badId);
    errorSpy.mockRestore();
  });
});
