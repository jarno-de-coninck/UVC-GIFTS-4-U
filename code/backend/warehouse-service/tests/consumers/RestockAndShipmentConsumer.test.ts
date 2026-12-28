import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { RestockStatus, RestockTrigger } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

describe('RestockConsumer and ShipmentConsumer (US-WH-11)', () => {
  let prisma: PrismaClient;
  let RestockConsumer: typeof import('../../src/consumers/RestockConsumer.js').RestockConsumer;
  let ShipmentConsumer: typeof import('../../src/consumers/ShipmentConsumer.js').ShipmentConsumer;

  beforeAll(async () => {
    createTestDatabase('test-restock-delivery-consumers');
    const prismaMod = await import('../../src/lib/prisma.js');
    const restockConsumerMod = await import('../../src/consumers/RestockConsumer.js');
    const shipmentConsumerMod = await import('../../src/consumers/ShipmentConsumer.js');
    prisma = prismaMod.prisma;
    RestockConsumer = restockConsumerMod.RestockConsumer;
    ShipmentConsumer = shipmentConsumerMod.ShipmentConsumer;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.restockDispatch.deleteMany();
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

  it('US-WH-11 AC1 & AC3: books full delivery on shipment.delivered, marks order RECEIVED, and publishes restock.received', async () => {
    const restockOrderId = randomUUID();
    const shipmentId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 125,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.CONFIRMED,
      },
    });

    const consumer = new ShipmentConsumer(prisma);
    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-20T10:00:00Z',
      producer: 'DHL',
      correlation_id: restockOrderId,
      data: {
        shipment_id: shipmentId,
        tracking_number: 'JVGL0612345678',
        request_id: randomUUID(),
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'RESTOCK_ORDER',
        reference_id: restockOrderId,
        is_redelivery: false,
        delivered_at: '2026-12-20T10:00:00Z',
      },
    });

    expect(result?.status).toBe('BOOKED');
    if (result?.status !== 'BOOKED') return;
    expect(result.quantityReceived).toBe(125);
    expect(result.isComplete).toBe(true);
    expect(result.restockStatus).toBe(RestockStatus.RECEIVED);

    const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(item.quantityOnHand).toBe(235); // 110 seeded + 125 delivered

    const order = await prisma.restockOrder.findUniqueOrThrow({ where: { restockOrderId } });
    expect(order.status).toBe(RestockStatus.RECEIVED);
    expect(order.quantityReceived).toBe(125);
    expect(order.receivedAt).not.toBeNull();

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(2); // stock.level_changed + restock.received
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, RoutingKey.RESTOCK_RECEIVED, result.event);

    // Duplicate delivery with same shipment_id is ignored
    const duplicate = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-20T10:05:00Z',
      producer: 'DHL',
      correlation_id: restockOrderId,
      data: {
        shipment_id: shipmentId,
        tracking_number: 'JVGL0612345678',
        request_id: randomUUID(),
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'RESTOCK_ORDER',
        reference_id: restockOrderId,
        is_redelivery: false,
        delivered_at: '2026-12-20T10:00:00Z',
      },
    });
    expect(duplicate?.status).toBe('DUPLICATE');
    const afterDup = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(afterDup.quantityOnHand).toBe(235);
  });

  it('US-WH-11 AC2: persists partial dispatches in DB, deduplicates restock.dispatched by event_id, and consumes oldest first', async () => {
    const restockOrderId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 100,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.CONFIRMED,
      },
    });

    const restockConsumer = new RestockConsumer(prisma);
    const dispatchEventId = randomUUID();
    const firstDispatchMsg = {
      event_id: dispatchEventId,
      event_type: RoutingKey.RESTOCK_DISPATCHED,
      event_version: 1,
      occurred_at: '2026-12-16T09:00:00Z',
      producer: 'HK_EXPORT',
      correlation_id: restockOrderId,
      data: {
        restock_order_id: restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 100,
        quantity_dispatched: 30,
        is_partial: true,
        dispatched_at: '2026-12-16T09:00:00Z',
      },
    };

    // First delivery of restock.dispatched is saved; duplicate with same event_id is ignored
    expect(await restockConsumer.handle(firstDispatchMsg)).toBe(true);
    expect(await restockConsumer.handle(firstDispatchMsg)).toBe(false);
    expect(await prisma.restockDispatch.count({ where: { restockOrderId } })).toBe(1);

    // Fresh ShipmentConsumer instance (simulating restart) still reads persisted dispatch from DB
    const shipmentConsumer = new ShipmentConsumer(prisma);
    const first = await shipmentConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-20T10:00:00Z',
      producer: 'DHL',
      correlation_id: restockOrderId,
      data: {
        shipment_id: randomUUID(),
        tracking_number: 'JVGL0612345679',
        request_id: randomUUID(),
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'RESTOCK_ORDER',
        reference_id: restockOrderId,
        is_redelivery: false,
        delivered_at: '2026-12-20T10:00:00Z',
      },
    });

    expect(first?.status).toBe('BOOKED');
    if (first?.status !== 'BOOKED') return;
    expect(first.quantityReceived).toBe(30);
    expect(first.isComplete).toBe(false);
    expect(first.restockStatus).toBe(RestockStatus.PARTIALLY_RECEIVED);

    const midOrder = await prisma.restockOrder.findUniqueOrThrow({ where: { restockOrderId } });
    expect(midOrder.status).toBe(RestockStatus.PARTIALLY_RECEIVED);
    expect(midOrder.quantityReceived).toBe(30);

    // Second partial dispatch of remaining 70
    await restockConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_DISPATCHED,
      event_version: 1,
      occurred_at: '2026-12-22T09:00:00Z',
      producer: 'HK_EXPORT',
      correlation_id: restockOrderId,
      data: {
        restock_order_id: restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 100,
        quantity_dispatched: 70,
        is_partial: false,
        dispatched_at: '2026-12-22T09:00:00Z',
      },
    });

    const second = await shipmentConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-25T10:00:00Z',
      producer: 'DHL',
      correlation_id: restockOrderId,
      data: {
        shipment_id: randomUUID(),
        tracking_number: 'JVGL0612345680',
        request_id: randomUUID(),
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'RESTOCK_ORDER',
        reference_id: restockOrderId,
        is_redelivery: false,
        delivered_at: '2026-12-25T10:00:00Z',
      },
    });

    expect(second?.status).toBe('BOOKED');
    if (second?.status !== 'BOOKED') return;
    expect(second.quantityReceived).toBe(70);
    expect(second.isComplete).toBe(true);
    expect(second.restockStatus).toBe(RestockStatus.RECEIVED);

    const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(item.quantityOnHand).toBe(210); // 110 + 30 + 70
  });

  it('updates restock order status on restock.confirmed and restock.delayed, and ignores non-restock deliveries', async () => {
    const restockOrderId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId,
        sku: 'TSH-WHT-M-001',
        quantityOrdered: 50,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.ORDERED,
      },
    });

    const restockConsumer = new RestockConsumer(prisma);
    const shipmentConsumer = new ShipmentConsumer(prisma);

    await restockConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_CONFIRMED,
      event_version: 1,
      occurred_at: '2026-12-15T10:00:00Z',
      producer: 'HK_EXPORT',
      correlation_id: restockOrderId,
      data: {
        restock_order_id: restockOrderId,
        sku: 'TSH-WHT-M-001',
        quantity_ordered: 50,
        expected_delivery_date: '2026-12-29T10:00:00Z',
      },
    });

    const confirmed = await prisma.restockOrder.findUniqueOrThrow({ where: { restockOrderId } });
    expect(confirmed.status).toBe(RestockStatus.CONFIRMED);

    await restockConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_DELAYED,
      event_version: 1,
      occurred_at: '2026-12-18T10:00:00Z',
      producer: 'HK_EXPORT',
      correlation_id: restockOrderId,
      data: {
        restock_order_id: restockOrderId,
        sku: 'TSH-WHT-M-001',
        exception: {
          exception_type: 'DISPATCH_DELAY',
          problem_dimension: 'TIME',
          reason: 'Supplier backlog',
          revised_date: '2027-01-03T10:00:00Z',
        },
      },
    });

    const delayed = await prisma.restockOrder.findUniqueOrThrow({ where: { restockOrderId } });
    expect(delayed.status).toBe(RestockStatus.DELAYED);
    expect(delayed.expectedDeliveryDate?.toISOString()).toBe('2027-01-03T10:00:00.000Z');

    const ignored = await shipmentConsumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.SHIPMENT_DELIVERED,
      event_version: 1,
      occurred_at: '2026-12-18T12:00:00Z',
      producer: 'DHL',
      correlation_id: randomUUID(),
      data: {
        shipment_id: randomUUID(),
        tracking_number: 'JVGL0612345681',
        request_id: randomUUID(),
        leg: 'PRINTZ_TO_CUSTOMER',
        reference_type: 'ORDER',
        reference_id: randomUUID(),
        is_redelivery: false,
        delivered_at: '2026-12-18T12:00:00Z',
      },
    });
    expect(ignored?.status).toBe('IGNORED');
  });
});
