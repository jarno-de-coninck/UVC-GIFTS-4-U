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
    await prisma.pendingReturn.deleteMany();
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

  it('US-WH-03 AC1 & AC2: waits for CUSTOMER_TO_WAREHOUSE shipment.delivered before increasing stock once and ignoring duplicates', async () => {
    const returnId = randomUUID();
    const orderId = randomUUID();
    const shipmentId = randomUUID();
    const consumer = new ReturnConsumer(prisma);

    const resolvedMsg = {
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RESOLVED,
      event_version: 1,
      occurred_at: '2026-12-15T14:00:00Z',
      producer: 'WEBSHOP',
      correlation_id: orderId,
      data: {
        return_id: returnId,
        order_id: orderId,
        order_item_id: randomUUID(),
        sku: 'MUG-WHT-330ML-001',
        quantity: 3,
        reason: 'WRONG_PRODUCT',
        resolution: 'REFUND',
        requires_physical_return: true,
      },
    };

    const registered = await consumer.handle(resolvedMsg);
    expect(registered).toEqual({ status: 'PENDING_DELIVERY', returnId });

    // Stock must NOT change yet until DHL delivers the return
    const beforeDelivery = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(beforeDelivery.quantityOnHand).toBe(110);
    expect(await prisma.outboxEvent.count()).toBe(0);

    // Duplicate return.resolved is ignored
    expect(await consumer.handle(resolvedMsg)).toEqual({ status: 'DUPLICATE' });

    const deliveredMsg = {
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-18T10:00:00Z',
      producer: 'DHL',
      correlation_id: orderId,
      data: {
        shipment_id: shipmentId,
        tracking_number: 'DHL-RET-001',
        leg: 'CUSTOMER_TO_WAREHOUSE',
        reference_type: 'RETURN',
        reference_id: returnId,
        order_id: orderId,
        delivered_at: '2026-12-18T10:00:00Z',
      },
    };

    const delivered = await consumer.handleShipmentDelivered(deliveredMsg);
    expect(delivered?.status).toBe('PROCESSED');
    if (delivered?.status !== 'PROCESSED') return;
    expect(delivered.restocked).toBe(true);

    const afterDelivery = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(afterDelivery.quantityOnHand).toBe(113); // 110 seeded + 3 returned

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(2); // stock.level_changed + return.received
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, RoutingKey.RETURN_RECEIVED, delivered.event);

    // AC2: duplicate delivery does not change stock a second time
    const duplicateDelivery = await consumer.handleShipmentDelivered(deliveredMsg);
    expect(duplicateDelivery).toEqual({ status: 'DUPLICATE' });

    const afterDuplicate = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(afterDuplicate.quantityOnHand).toBe(113);
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-WHT-330ML-001' } })).toBe(1);
  });

  it('US-WH-03 AC3: does not add damaged returns to sellable stock and publishes return.received with restocked false on delivery', async () => {
    const returnId = randomUUID();
    const orderId = randomUUID();
    const consumer = new ReturnConsumer(prisma);

    await consumer.handle({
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
        sku: 'MUG-WHT-330ML-001',
        quantity: 2,
        reason: 'DAMAGED',
        resolution: 'REPLACEMENT',
        requires_physical_return: true,
      },
    });

    const result = await consumer.handleShipmentDelivered({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-18T11:00:00Z',
      producer: 'DHL',
      correlation_id: orderId,
      data: {
        shipment_id: randomUUID(),
        tracking_number: 'DHL-RET-002',
        leg: 'CUSTOMER_TO_WAREHOUSE',
        reference_type: 'RETURN',
        reference_id: returnId,
        order_id: orderId,
        delivered_at: '2026-12-18T11:00:00Z',
      },
    });

    expect(result?.status).toBe('PROCESSED');
    if (result?.status !== 'PROCESSED') return;
    expect(result.restocked).toBe(false);
    expect(result.event.data).toMatchObject({
      return_id: returnId,
      order_id: orderId,
      sku: 'MUG-WHT-330ML-001',
      quantity: 2,
      restocked: false,
    });

    const item = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(item.quantityOnHand).toBe(110); // unchanged
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-WHT-330ML-001' } })).toBe(0);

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
        sku: 'MUG-WHT-330ML-001',
        quantity: 1,
        reason: 'WRONG_PRINT',
        resolution: 'REFUND',
        requires_physical_return: false,
      },
    });

    expect(result).toEqual({ status: 'IGNORED' });
    expect(await prisma.pendingReturn.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('rejects return.resolved missing required sku, quantity or reason', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const consumer = new ReturnConsumer(prisma);

    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RESOLVED,
      event_version: 1,
      occurred_at: '2026-12-15T14:25:00Z',
      producer: 'WEBSHOP',
      correlation_id: randomUUID(),
      data: {
        return_id: randomUUID(),
        order_id: randomUUID(),
        order_item_id: randomUUID(),
        resolution: 'REFUND',
        requires_physical_return: true,
      },
    });

    expect(result).toBeNull();
    errorSpy.mockRestore();
  });

  it('ignores shipment.delivered for non-return legs', async () => {
    const consumer = new ReturnConsumer(prisma);
    const result = await consumer.handleShipmentDelivered({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-18T12:00:00Z',
      producer: 'DHL',
      correlation_id: randomUUID(),
      data: {
        shipment_id: randomUUID(),
        tracking_number: 'DHL-ORD-001',
        leg: 'WAREHOUSE_TO_PRINTZ',
        reference_type: 'ORDER',
        reference_id: randomUUID(),
        delivered_at: '2026-12-18T12:00:00Z',
      },
    });

    expect(result).toEqual({ status: 'IGNORED' });
  });
});
