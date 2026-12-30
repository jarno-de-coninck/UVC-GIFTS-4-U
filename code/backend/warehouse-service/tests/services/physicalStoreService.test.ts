import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { MovementType } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../../src/messaging/incomingSchemas.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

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

describe('physicalStoreService (US-WH-15 & US-WH-16)', () => {
  let prisma: PrismaClient;
  let simulatePhysicalStoreSales: typeof import('../../src/services/physicalStoreService.js').simulatePhysicalStoreSales;
  let restockPhysicalStoreForSku: typeof import('../../src/services/physicalStoreService.js').restockPhysicalStoreForSku;
  let allocateWithStorePriority: typeof import('../../src/services/physicalStoreService.js').allocateWithStorePriority;
  let reserveOrder: typeof import('../../src/services/reservationService.js').reserveOrder;
  let recordRestockDelivery: typeof import('../../src/services/stockMovementService.js').recordRestockDelivery;

  beforeAll(async () => {
    createTestDatabase('test-physical-store');
    const prismaMod = await import('../../src/lib/prisma.js');
    const storeMod = await import('../../src/services/physicalStoreService.js');
    const reservationMod = await import('../../src/services/reservationService.js');
    const stockMod = await import('../../src/services/stockMovementService.js');
    prisma = prismaMod.prisma;
    simulatePhysicalStoreSales = storeMod.simulatePhysicalStoreSales;
    restockPhysicalStoreForSku = storeMod.restockPhysicalStoreForSku;
    allocateWithStorePriority = storeMod.allocateWithStorePriority;
    reserveOrder = reservationMod.reserveOrder;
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

  it('US-WH-15 AC1 & AC2: simulates store sales (emitting stock.level_changed) and tops up store stock via applyStockMovement', async () => {
    // MUG-WHT-330ML-001 starts with warehouse=110, physicalStoreStock=15, physicalStoreMinStock=8
    const afterSales = await simulatePhysicalStoreSales({ 'MUG-WHT-330ML-001': 10 }, prisma);
    expect(afterSales['MUG-WHT-330ML-001']).toBe(5); // below min 8

    // Sale itself emits stock.level_changed with updated physical_store_stock
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_LEVEL_CHANGED,
      expect.objectContaining({
        data: expect.objectContaining({
          sku: 'MUG-WHT-330ML-001',
          quantity_on_hand: 110,
          physical_store_stock: 5,
          quantity_delta: 0,
        }),
      }),
    );

    const transfer = await restockPhysicalStoreForSku('MUG-WHT-330ML-001', prisma);
    expect(transfer).toEqual({
      sku: 'MUG-WHT-330ML-001',
      moved: 3,
      physicalStoreStock: 8,
      warehouseQuantityOnHand: 107,
    });

    const movements = await prisma.stockMovement.findMany({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      movementType: MovementType.PHYSICAL_STORE_RESTOCK,
      quantityDelta: -3,
    });

    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_LEVEL_CHANGED,
      expect.objectContaining({
        data: expect.objectContaining({
          sku: 'MUG-WHT-330ML-001',
          quantity_on_hand: 107,
          physical_store_stock: 8,
          quantity_delta: -3,
        }),
      }),
    );
  });

  it('triggers automatic restock.ordered when topping up physical store drops warehouse below reorder point', async () => {
    // defaultReorderPoint is 50; set warehouse to 52, store needs 5 -> warehouse drops to 47 (< 50)
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 52, physicalStoreStock: 3, physicalStoreMinStock: 8 },
    });

    const transfer = await restockPhysicalStoreForSku('MUG-WHT-330ML-001', prisma);
    expect(transfer?.moved).toBe(5);

    const restockOrders = await prisma.restockOrder.findMany({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(restockOrders).toHaveLength(1);
    expect(
      await prisma.outboxEvent.count({ where: { eventType: RoutingKey.RESTOCK_ORDERED } }),
    ).toBe(1);
  });

  it('US-WH-16 AC1, AC2 & AC3: allocates incoming restock in order physical store -> B2B -> B2C', async () => {
    // Warehouse has 0, store has 3 (needs 5 to reach min 8).
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 0, physicalStoreStock: 3, physicalStoreMinStock: 8 },
    });

    const b2cOrder = makeOrder('MUG-WHT-330ML-001', 5, false, '2026-12-15T09:00:00Z');
    const b2bOrder = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T09:05:00Z');

    // Both orders wait because warehouse is empty
    expect((await reserveOrder(b2cOrder, prisma)).status).toBe('INSUFFICIENT_STOCK');
    expect((await reserveOrder(b2bOrder, prisma)).status).toBe('INSUFFICIENT_STOCK');

    // Delivery of 10 mugs arrives:
    // 1. Store gets 5 (reaches min 8), leaving 5 in warehouse
    // 2. Waiting B2B order gets 5
    // 3. Waiting B2C order stays waiting
    await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 10,
        restockOrderId: randomUUID(),
        idempotencyKey: 'store-priority-delivery-1',
      },
      prisma,
    );

    const item = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(item.physicalStoreStock).toBe(8);
    expect(item.quantityOnHand).toBe(5);

    expect(
      await prisma.stockReservation.count({ where: { orderId: b2bOrder.data.order_id } }),
    ).toBe(1);
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2cOrder.data.order_id } }),
    ).toBe(0);

    const waiting = await prisma.waitingOrder.findMany();
    expect(waiting).toHaveLength(1);
    expect(waiting[0].orderId).toBe(b2cOrder.data.order_id);

    // Direct allocateWithStorePriority still works using shared priority sort
    const direct = await allocateWithStorePriority([], prisma);
    expect(direct.storeTransfers).toHaveLength(0);
    expect(direct.orderResults).toHaveLength(0);
  });

  it('POST /inventory/physical-store/simulate returns 400 on non-integer sales quantities and 200 on valid input', async () => {
    const request = (await import('supertest')).default;
    const { app } = await import('../../src/app.js');

    const badRes = await request(app)
      .post('/inventory/physical-store/simulate')
      .send({ sales: { 'MUG-WHT-330ML-001': 'abc' } });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post('/inventory/physical-store/simulate')
      .send({ sales: { 'MUG-WHT-330ML-001': 10 } });
    expect(okRes.status).toBe(200);
    expect(okRes.body.sales['MUG-WHT-330ML-001']).toBe(5);
    expect(okRes.body.transfers).toHaveLength(1);
    expect(okRes.body.transfers[0]).toMatchObject({
      sku: 'MUG-WHT-330ML-001',
      moved: 3,
      physicalStoreStock: 8,
    });
  });

  it('allocates physical store first, then B2B, then B2C when handleRestockShipmentDelivered books a DHL delivery', async () => {
    const { handleRestockShipmentDelivered } = await import(
      '../../src/services/restockDeliveryService.js'
    );
    const { RestockStatus, RestockTrigger } = await import('../../src/generated/prisma/client.js');

    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 0, physicalStoreStock: 3, physicalStoreMinStock: 8 },
    });

    const b2cOrder = makeOrder('MUG-WHT-330ML-001', 5, false, '2026-12-15T09:00:00Z');
    const b2bOrder = makeOrder('MUG-WHT-330ML-001', 5, true, '2026-12-15T09:05:00Z');
    await reserveOrder(b2cOrder, prisma);
    await reserveOrder(b2bOrder, prisma);

    const restockOrderId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId,
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 10,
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
          tracking_number: 'DHL-STORE-PRIO-1',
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
    const item = await prisma.inventoryItem.findUniqueOrThrow({
      where: { sku: 'MUG-WHT-330ML-001' },
    });
    expect(item.physicalStoreStock).toBe(8);
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2bOrder.data.order_id } }),
    ).toBe(1);
    expect(
      await prisma.stockReservation.count({ where: { orderId: b2cOrder.data.order_id } }),
    ).toBe(0);
  });
});
