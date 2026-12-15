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
      is_priority: isPriority,
      items: [{ order_item_id: randomUUID(), sku, quantity }],
    },
  };
}

describe('physicalStoreService (US-WH-15 & US-WH-16)', () => {
  let prisma: PrismaClient;
  let simulatePhysicalStoreSales: typeof import('../../src/services/physicalStoreService.js').simulatePhysicalStoreSales;
  let restockPhysicalStoreForSku: typeof import('../../src/services/physicalStoreService.js').restockPhysicalStoreForSku;
  let allocateWithStorePriority: typeof import('../../src/services/physicalStoreService.js').allocateWithStorePriority;

  beforeAll(async () => {
    createTestDatabase('test-physical-store');
    const prismaMod = await import('../../src/lib/prisma.js');
    const storeMod = await import('../../src/services/physicalStoreService.js');
    prisma = prismaMod.prisma;
    simulatePhysicalStoreSales = storeMod.simulatePhysicalStoreSales;
    restockPhysicalStoreForSku = storeMod.restockPhysicalStoreForSku;
    allocateWithStorePriority = storeMod.allocateWithStorePriority;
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

  it('US-WH-15 AC1 & AC2: simulates store sales and tops up store stock from warehouse with a stock movement', async () => {
    // MUG-001 starts with warehouse=200, physicalStoreStock=30, physicalStoreMinStock=15
    const afterSales = await simulatePhysicalStoreSales({ 'MUG-001': 20 }, prisma);
    expect(afterSales['MUG-001']).toBe(10); // below min 15

    const transfer = await restockPhysicalStoreForSku('MUG-001', prisma);
    expect(transfer).toEqual({
      sku: 'MUG-001',
      moved: 5,
      physicalStoreStock: 15,
      warehouseQuantityOnHand: 195,
    });

    const movements = await prisma.stockMovement.findMany({ where: { sku: 'MUG-001' } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      movementType: MovementType.PHYSICAL_STORE_RESTOCK,
      quantityDelta: -5,
    });

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_LEVEL_CHANGED,
      expect.objectContaining({
        data: expect.objectContaining({
          sku: 'MUG-001',
          quantity_on_hand: 195,
          physical_store_stock: 15,
          quantity_delta: -5,
        }),
      }),
    );
  });

  it('US-WH-16 AC1, AC2 & AC3: allocates limited stock in order physical store -> B2B -> B2C', async () => {
    // Warehouse has 10 mugs. Store has 10 (needs 5 to reach min 15).
    // Remaining after store gets 5 = 5 mugs -> enough for B2B (5), B2C (5) gets out_of_stock.
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-001' },
      data: { quantityOnHand: 10, physicalStoreStock: 10, physicalStoreMinStock: 15 },
    });

    const b2cOrder = makeOrder('MUG-001', 5, false, '2026-12-15T09:00:00Z');
    const b2bOrder = makeOrder('MUG-001', 5, true, '2026-12-15T09:05:00Z');

    const { storeTransfers, orderResults } = await allocateWithStorePriority(
      [b2cOrder, b2bOrder],
      prisma,
    );

    // 1. Store supplied first
    expect(storeTransfers).toHaveLength(1);
    expect(storeTransfers[0]).toMatchObject({
      sku: 'MUG-001',
      moved: 5,
      physicalStoreStock: 15,
      warehouseQuantityOnHand: 5,
    });

    // 2. B2B reserved second
    expect(orderResults[0].orderId).toBe(b2bOrder.data.order_id);
    expect(orderResults[0].result.status).toBe('RESERVED');

    // 3. B2C gets out_of_stock
    expect(orderResults[1].orderId).toBe(b2cOrder.data.order_id);
    expect(orderResults[1].result.status).toBe('INSUFFICIENT_STOCK');
  });
});
