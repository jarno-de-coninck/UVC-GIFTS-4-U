import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

describe('ReturnConsumer (US-WH-03)', () => {
  let prisma: PrismaClient;
  let ReturnConsumer: typeof import('../../src/consumers/ReturnConsumer.js').ReturnConsumer;

  beforeAll(async () => {
    createTestDatabase('test-return-consumer');
    const prismaMod = await import('../../src/lib/prisma.js');
    const consumerMod = await import('../../src/consumers/ReturnConsumer.js');
    prisma = prismaMod.prisma;
    ReturnConsumer = consumerMod.ReturnConsumer;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.restockOrder.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('US-WH-03 AC1 & AC2: increases stock once on return.resolved and ignores duplicate event_id', async () => {
    const returnId = randomUUID();
    const orderId = randomUUID();
    const eventId = randomUUID();
    const consumer = new ReturnConsumer(prisma);

    const message = {
      event_id: eventId,
      event_type: RoutingKey.RETURN_RESOLVED,
      event_version: 1,
      occurred_at: '2026-12-15T14:00:00Z',
      producer: 'WEBSHOP',
      correlation_id: orderId,
      data: {
        return_id: returnId,
        order_id: orderId,
        order_item_id: randomUUID(),
        resolution: 'REFUND',
        requires_physical_return: true,
        sku: 'MUG-001',
        quantity: 3,
        reason: 'WRONG_PRODUCT',
      },
    };

    const first = await consumer.handle(message);
    expect(first?.status).toBe('PROCESSED');
    if (first?.status !== 'PROCESSED') return;
    expect(first.restocked).toBe(true);

    const itemAfterFirst = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-001' } });
    expect(itemAfterFirst.quantityOnHand).toBe(203); // 200 seeded + 3 returned

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(2); // stock.level_changed + return.received
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, RoutingKey.RETURN_RECEIVED, first.event);

    // AC2: receiving the exact same event_id again does not change stock a second time
    const second = await consumer.handle(message);
    expect(second?.status).toBe('DUPLICATE');

    const itemAfterSecond = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-001' } });
    expect(itemAfterSecond.quantityOnHand).toBe(203);
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-001' } })).toBe(1);
  });

  it('US-WH-03 AC3: does not add damaged returns to sellable stock and publishes return.received with restocked false', async () => {
    const returnId = randomUUID();
    const orderId = randomUUID();
    const consumer = new ReturnConsumer(prisma);

    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RESOLVED,
      event_version: 1,
      occurred_at: '2026-12-15T14:10:00Z',
      producer: 'WEBSHOP',
      correlation_id: orderId,
      data: {
        return_id: returnId,
        order_id: orderId,
        order_item_id: randomUUID(),
        resolution: 'REPLACEMENT',
        requires_physical_return: true,
        sku: 'MUG-001',
        quantity: 2,
        reason: 'DAMAGED',
      },
    });

    expect(result?.status).toBe('PROCESSED');
    if (result?.status !== 'PROCESSED') return;
    expect(result.restocked).toBe(false);
    expect(result.event.data).toMatchObject({
      return_id: returnId,
      order_id: orderId,
      sku: 'MUG-001',
      quantity: 2,
      restocked: false,
    });

    const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-001' } });
    expect(item.quantityOnHand).toBe(200); // unchanged
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-001' } })).toBe(0);

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(1); // only return.received
  });

  it('ignores return.resolved when no physical return is required', async () => {
    const orderId = randomUUID();
    const consumer = new ReturnConsumer(prisma);

    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RESOLVED,
      event_version: 1,
      occurred_at: '2026-12-15T14:20:00Z',
      producer: 'WEBSHOP',
      correlation_id: orderId,
      data: {
        return_id: randomUUID(),
        order_id: orderId,
        order_item_id: randomUUID(),
        resolution: 'REFUND',
        requires_physical_return: false,
        sku: 'MUG-001',
        quantity: 1,
      },
    });

    expect(result?.status).toBe('IGNORED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});
