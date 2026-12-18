import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { RoutingKey } from '../../src/messaging/topology.js';

describe('OrderConsumer', () => {
  let prisma: PrismaClient;
  let OrderConsumer: typeof import('../../src/consumers/OrderConsumer.js').OrderConsumer;

  beforeAll(async () => {
    createTestDatabase('test-order-consumer');
    const prismaMod = await import('../../src/lib/prisma.js');
    const consumerMod = await import('../../src/consumers/OrderConsumer.js');
    prisma = prismaMod.prisma;
    OrderConsumer = consumerMod.OrderConsumer;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reserves stock and saves stock.reserved in the outbox for a valid order.received event', async () => {
    const orderId = randomUUID();
    const consumer = new OrderConsumer(prisma);

    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.ORDER_RECEIVED,
      event_version: 1,
      occurred_at: '2026-12-09T13:05:00Z',
      producer: 'WEBSHOP',
      correlation_id: orderId,
      data: {
        order_id: orderId,
        order_number: 'G4U-2026-000777',
        customer_id: randomUUID(),
        customer_type: 'B2C',
        is_priority: false,
        items: [{ order_item_id: randomUUID(), sku: 'MUG-WHT-330ML-001', quantity: 2 }],
        delivery_address: {
          street: 'Kerkstraat 1',
          postal_code: '4331 AA',
          city: 'Middelburg',
          country: 'NL',
        },
        promised_delivery_date: '2026-12-15T17:00:00Z',
        placed_at: '2026-12-09T13:05:00Z',
      },
    });

    expect(result?.status).toBe('RESERVED');
    expect(await prisma.stockReservation.count({ where: { orderId } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { eventType: RoutingKey.STOCK_RESERVED } })).toBe(1);
  });

  it('logs and ignores invalid order.received messages', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const consumer = new OrderConsumer(prisma);

    const result = await consumer.handle({ event_type: 'order.received', data: {} });

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    expect(await prisma.outboxEvent.count()).toBe(0);
    errorSpy.mockRestore();
  });
});
