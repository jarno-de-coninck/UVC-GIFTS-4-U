import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { RestockStatus, RestockTrigger } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

describe('restockService (US-WH-12 & US-WH-14)', () => {
  let prisma: PrismaClient;
  let checkAndOrderRestock: typeof import('../../src/services/restockService.js').checkAndOrderRestock;
  let setRestockLeadTimeDays: typeof import('../../src/services/restockService.js').setRestockLeadTimeDays;
  let resetRestockLeadTimeDays: typeof import('../../src/services/restockService.js').resetRestockLeadTimeDays;
  let recordBlanksShipped: typeof import('../../src/services/stockMovementService.js').recordBlanksShipped;

  beforeAll(async () => {
    createTestDatabase('test-restock-service');
    const prismaMod = await import('../../src/lib/prisma.js');
    const restockMod = await import('../../src/services/restockService.js');
    const movementMod = await import('../../src/services/stockMovementService.js');
    prisma = prismaMod.prisma;
    checkAndOrderRestock = restockMod.checkAndOrderRestock;
    setRestockLeadTimeDays = restockMod.setRestockLeadTimeDays;
    resetRestockLeadTimeDays = restockMod.resetRestockLeadTimeDays;
    recordBlanksShipped = movementMod.recordBlanksShipped;
  });

  beforeEach(async () => {
    resetRestockLeadTimeDays();
    await prisma.outboxEvent.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.restockOrder.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterEach(() => {
    resetRestockLeadTimeDays();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('US-WH-12 AC1 & AC2: orders batch quantity when stock drops below reorder point, and avoids duplicate open orders', async () => {
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    // MUG-001 starts at 200 with reorder point 100 and batch size 250
    await recordBlanksShipped(
      { sku: 'MUG-001', quantity: 110, orderId: 'ord-1', idempotencyKey: 'auto-1' },
      prisma,
    );

    const orders = await prisma.restockOrder.findMany({ where: { sku: 'MUG-001' } });
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      sku: 'MUG-001',
      quantityOrdered: 250,
      triggerType: RestockTrigger.AUTOMATIC,
      status: RestockStatus.ORDERED,
    });

    expect(await relay.runOnce()).toBe(2); // stock.level_changed + restock.ordered
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.RESTOCK_ORDERED,
      expect.objectContaining({
        correlation_id: orders[0].restockOrderId,
        data: expect.objectContaining({
          restock_order_id: orders[0].restockOrderId,
          sku: 'MUG-001',
          quantity_ordered: 250,
          trigger_type: 'AUTOMATIC',
        }),
      }),
    );

    // AC2: dropping further while the restock order is still open does not create a second order
    await recordBlanksShipped(
      { sku: 'MUG-001', quantity: 20, orderId: 'ord-2', idempotencyKey: 'auto-2' },
      prisma,
    );
    expect(await prisma.restockOrder.count({ where: { sku: 'MUG-001' } })).toBe(1);
  });

  it('US-WH-12 AC3: uses an updated default reorder point on the next check', async () => {
    // MUG-001 has 200 on hand; raising reorder point to 220 triggers a restock on the next check
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-001' },
      data: { defaultReorderPoint: 220 },
    });

    const result = await checkAndOrderRestock('MUG-001', { avgDailySales: 0 }, prisma);
    expect(result).not.toBeNull();
    expect(result?.event.data.quantity_ordered).toBe(250);
  });

  it('US-WH-14 AC1: reorders when projected stock in 14 days drops below the reorder point', async () => {
    // MUG-001 has 200 on hand, reorder point 100.
    // At 10 units/day over 14 days -> expected stock = 200 - 140 = 60 < 100 -> reorder!
    const result = await checkAndOrderRestock('MUG-001', { avgDailySales: 10 }, prisma);

    expect(result).not.toBeNull();
    expect(result?.event.data.sku).toBe('MUG-001');
  });

  it('US-WH-14 AC2: applies a seasonal threshold starting within 14 days', async () => {
    const now = new Date('2026-12-01T10:00:00Z');
    await prisma.seasonalThreshold.create({
      data: {
        sku: 'MUG-001',
        label: 'Christmas peak',
        minStockLevel: 260,
        batchSize: 400,
        startDate: new Date('2026-12-10T00:00:00Z'), // 9 days ahead (< 14 days)
        endDate: new Date('2026-12-31T23:59:59Z'),
      },
    });

    const result = await checkAndOrderRestock('MUG-001', { now, avgDailySales: 0 }, prisma);

    expect(result).not.toBeNull();
    expect(result?.event.data.quantity_ordered).toBe(400);
    expect(result?.event.data.requested_delivery_date).toBe('2026-12-15T10:00:00.000Z');
  });

  it('US-WH-14 AC3: uses an updated lead time setting on the next check', async () => {
    const now = new Date('2026-12-01T10:00:00Z');
    // At 10 units/day: with 7-day lead time -> 200 - 70 = 130 >= 100 (no reorder)
    setRestockLeadTimeDays(7);
    const shortLead = await checkAndOrderRestock('MUG-001', { now, avgDailySales: 10 }, prisma);
    expect(shortLead).toBeNull();

    // With 12-day lead time -> 200 - 120 = 80 < 100 (reorders, delivery date = +12 days)
    setRestockLeadTimeDays(12);
    const longerLead = await checkAndOrderRestock('MUG-001', { now, avgDailySales: 10 }, prisma);
    expect(longerLead).not.toBeNull();
    expect(longerLead?.event.data.requested_delivery_date).toBe('2026-12-13T10:00:00.000Z');
  });
});
