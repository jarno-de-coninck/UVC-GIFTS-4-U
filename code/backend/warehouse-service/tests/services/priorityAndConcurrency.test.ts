import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { ReservationStatus } from '../../src/generated/prisma/client.js';
import type { OrderReceivedEvent } from '../../src/messaging/incomingSchemas.js';
import { RoutingKey } from '../../src/messaging/topology.js';

function makeOrder(
  sku: string,
  quantity: number,
  isPriority: boolean,
  occurredAt: string,
): OrderReceivedEvent {
  const orderId = randomUUID();
  return {
    event_id: randomUUID(),
    event_type: RoutingKey.ORDER_RECEIVED,
    event_version: 1,
    occurred_at: occurredAt,
    producer: 'WEBSHOP',
    correlation_id: orderId,
    data: {
      order_id: orderId,
      order_number: `G4U-2026-${orderId.slice(0, 6)}`,
      is_priority: isPriority,
      items: [{ order_item_id: randomUUID(), sku, quantity }],
      delivery_address: {
        street: 'Kerkstraat 10',
        postal_code: '4331 AA',
        city: 'Middelburg',
        country: 'NL',
      },
      promised_delivery_date: '2026-12-22T12:00:00Z',
    },
  };
}

describe('priority reservations and concurrency (US-WH-09 & US-WH-10)', () => {
  let prisma: PrismaClient;
  let reserveOrder: typeof import('../../src/services/reservationService.js').reserveOrder;
  let reserveOrdersByPriority: typeof import('../../src/services/priorityReservationService.js').reserveOrdersByPriority;
  let recordRestockDelivery: typeof import('../../src/services/stockMovementService.js').recordRestockDelivery;

  beforeAll(async () => {
    createTestDatabase('test-priority-concurrency');
    const prismaMod = await import('../../src/lib/prisma.js');
    const reservationMod = await import('../../src/services/reservationService.js');
    const priorityMod = await import('../../src/services/priorityReservationService.js');
    const stockMod = await import('../../src/services/stockMovementService.js');
    prisma = prismaMod.prisma;
    reserveOrder = reservationMod.reserveOrder;
    reserveOrdersByPriority = priorityMod.reserveOrdersByPriority;
    recordRestockDelivery = stockMod.recordRestockDelivery;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.waitingOrder.deleteMany();
    await prisma.warehouseOrder.deleteMany();
    await prisma.pendingReturn.deleteMany();
    await prisma.restockDispatch.deleteMany();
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

  it('US-WH-09 AC1 & AC2: saves out-of-stock orders as waiting and reserves B2B before B2C when restock arrives', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 0 },
    });

    const b2cOrder = makeOrder('MUG-WHT-330ML-001', 5, false, '2026-12-15T10:00:00Z');
    const b2bOrder = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T10:05:00Z');

    // Both arrive while stock is 0 and are queued as waiting orders
    expect((await reserveOrder(b2cOrder, prisma)).status).toBe('INSUFFICIENT_STOCK');
    expect((await reserveOrder(b2bOrder, prisma)).status).toBe('INSUFFICIENT_STOCK');
    expect(await prisma.waitingOrder.count()).toBe(2);

    // Restock of 5 units arrives -> B2B waiting order is reserved first even though B2C arrived earlier
    await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 5,
        restockOrderId: randomUUID(),
        idempotencyKey: 'restock-batch-1',
      },
      prisma,
    );

    const b2bReservations = await prisma.stockReservation.findMany({
      where: { orderId: b2bOrder.data.order_id },
    });
    const b2cReservations = await prisma.stockReservation.findMany({
      where: { orderId: b2cOrder.data.order_id },
    });
    expect(b2bReservations).toHaveLength(1);
    expect(b2cReservations).toHaveLength(0);

    // B2C stays waiting until another delivery arrives
    const remainingWaiting = await prisma.waitingOrder.findMany();
    expect(remainingWaiting).toHaveLength(1);
    expect(remainingWaiting[0].orderId).toBe(b2cOrder.data.order_id);

    // Second restock of 5 units arrives -> B2C is now reserved too
    await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 5,
        restockOrderId: randomUUID(),
        idempotencyKey: 'restock-batch-2',
      },
      prisma,
    );
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2cOrder.data.order_id } }),
    ).toBe(1);
    expect(await prisma.waitingOrder.count()).toBe(0);
  });

  it('US-WH-09 AC3: reserves two B2B orders in order of arrival', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 5 },
    });

    const laterB2B = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T10:10:00Z');
    const earlierB2B = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T10:01:00Z');

    const outcomes = await reserveOrdersByPriority([laterB2B, earlierB2B], prisma);

    expect(outcomes[0].orderId).toBe(earlierB2B.data.order_id);
    expect(outcomes[0].result.status).toBe('RESERVED');
    expect(outcomes[1].orderId).toBe(laterB2B.data.order_id);
    expect(outcomes[1].result.status).toBe('INSUFFICIENT_STOCK');
  });

  it('US-WH-10 AC1: with 1 unit in stock and 2 parallel orders, reserves exactly 1 and sends out_of_stock to the other', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 1 },
    });

    const order1 = makeOrder('MUG-WHT-330ML-001', 1, false, '2026-12-15T11:00:00Z');
    const order2 = makeOrder('MUG-WHT-330ML-001', 1, false, '2026-12-15T11:00:00Z');

    const results = await Promise.all([
      reserveOrder(order1, prisma),
      reserveOrder(order2, prisma),
    ]);

    expect(results.filter((r) => r.status === 'RESERVED')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'INSUFFICIENT_STOCK')).toHaveLength(1);
    expect(
      await prisma.stockReservation.count({
        where: { sku: 'MUG-WHT-330ML-001', status: ReservationStatus.ACTIVE },
      }),
    ).toBe(1);
  });

  it('US-WH-10 AC2 & AC3: 20 parallel orders for 10 units create exactly 10 reservations and never exceed stock', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 10 },
    });

    const orders = Array.from({ length: 20 }, (_, i) =>
      makeOrder('MUG-WHT-330ML-001', 1, i % 3 === 0, '2026-12-15T11:05:00Z'),
    );

    const results = await Promise.all(orders.map((order) => reserveOrder(order, prisma)));

    const reservedResults = results.filter((r) => r.status === 'RESERVED');
    const shortResults = results.filter((r) => r.status === 'INSUFFICIENT_STOCK');
    expect(reservedResults).toHaveLength(10);
    expect(shortResults).toHaveLength(10);

    const activeReservations = await prisma.stockReservation.findMany({
      where: { sku: 'MUG-WHT-330ML-001', status: ReservationStatus.ACTIVE },
    });
    const totalReserved = activeReservations.reduce((sum, r) => sum + r.quantity, 0);
    const item = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });

    expect(activeReservations).toHaveLength(10);
    expect(totalReserved).toBe(10);
    expect(totalReserved).toBeLessThanOrEqual(item.quantityOnHand);
  });

  it('retries waiting orders in B2B-first order when handleRestockShipmentDelivered books a DHL delivery', async () => {
    const { handleRestockShipmentDelivered } = await import(
      '../../src/services/restockDeliveryService.js'
    );
    const { RestockStatus, RestockTrigger } = await import('../../src/generated/prisma/client.js');

    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 0 },
    });

    const b2cOrder = makeOrder('MUG-WHT-330ML-001', 5, false, '2026-12-15T10:00:00Z');
    const b2bOrder = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T10:05:00Z');
    await reserveOrder(b2cOrder, prisma);
    await reserveOrder(b2bOrder, prisma);

    const restockOrderId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 5,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.CONFIRMED,
      },
    });

    const booked = await handleRestockShipmentDelivered(
      {
        event_id: randomUUID(),
        event_type: RoutingKey.SHIPMENT_DELIVERED,
        event_version: 1,
        occurred_at: '2026-12-16T09:00:00Z',
        producer: 'DHL',
        correlation_id: restockOrderId,
        data: {
          shipment_id: randomUUID(),
          tracking_number: 'DHL-RESTOCK-1',
          request_id: randomUUID(),
          leg: 'SUPPLIER_TO_WAREHOUSE',
          reference_type: 'RESTOCK_ORDER',
          reference_id: restockOrderId,
          is_redelivery: false,
          delivered_at: '2026-12-16T09:00:00Z',
        },
      },
      prisma,
    );

    expect(booked.status).toBe('BOOKED');
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2bOrder.data.order_id } }),
    ).toBe(1);
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2cOrder.data.order_id } }),
    ).toBe(0);
  });
});
