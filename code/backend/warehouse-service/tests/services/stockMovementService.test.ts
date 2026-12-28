import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { MovementType, ReservationStatus } from '../../src/generated/prisma/client.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../src/lib/errors.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

describe('stockMovementService', () => {
  let prisma: PrismaClient;
  let recordRestockDelivery: typeof import('../../src/services/stockMovementService.js').recordRestockDelivery;
  let recordBlanksShipped: typeof import('../../src/services/stockMovementService.js').recordBlanksShipped;
  let recordReturnReceipt: typeof import('../../src/services/stockMovementService.js').recordReturnReceipt;
  let listStockMovements: typeof import('../../src/services/stockMovementService.js').listStockMovements;

  beforeAll(async () => {
    createTestDatabase('test-stock-movements');
    const prismaMod = await import('../../src/lib/prisma.js');
    const serviceMod = await import('../../src/services/stockMovementService.js');
    prisma = prismaMod.prisma;
    recordRestockDelivery = serviceMod.recordRestockDelivery;
    recordBlanksShipped = serviceMod.recordBlanksShipped;
    recordReturnReceipt = serviceMod.recordReturnReceipt;
    listStockMovements = serviceMod.listStockMovements;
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

  it('AC1: increases stock and saves a movement when a restock delivery is booked', async () => {
    const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });

    const result = await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 75,
        restockOrderId: 'restock-001',
        idempotencyKey: 'restock:restock-001:1',
      },
      prisma,
    );

    expect(result.applied).toBe(true);
    expect(result.quantity_on_hand).toBe(before.quantityOnHand + 75);
    expect(result.movement).toMatchObject({
      sku: 'MUG-WHT-330ML-001',
      movement_type: MovementType.RESTOCK_RECEIPT,
      quantity_delta: 75,
      reference_id: 'restock-001',
      reason: 'Restock delivery (restock-001)',
    });

    const after = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(after.quantityOnHand).toBe(before.quantityOnHand + 75);
  });

  it('AC2: decreases stock, marks active reservation dispatched, and saves a movement when blanks ship to PRINTZ', async () => {
    const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'TSH-WHT-M-001' } });
    await prisma.stockReservation.create({
      data: {
        reservationId: '11111111-1111-4111-8111-111111111111',
        orderId: 'order-123',
        sku: 'TSH-WHT-M-001',
        quantity: 25,
        priorityTier: 'B2B',
        status: ReservationStatus.ACTIVE,
      },
    });

    const result = await recordBlanksShipped(
      {
        sku: 'TSH-WHT-M-001',
        quantity: 25,
        orderId: 'order-123',
        idempotencyKey: 'ship:order-123:TSH-WHT-M-001',
      },
      prisma,
    );

    expect(result.applied).toBe(true);
    expect(result.quantity_on_hand).toBe(before.quantityOnHand - 25);
    expect(result.movement).toMatchObject({
      sku: 'TSH-WHT-M-001',
      movement_type: MovementType.ORDER_RESERVATION,
      quantity_delta: -25,
      reference_id: 'order-123',
      reason: 'Shipped to PRINTZ (order-123)',
    });

    const reservation = await prisma.stockReservation.findUniqueOrThrow({
      where: { reservationId: '11111111-1111-4111-8111-111111111111' },
    });
    expect(reservation.status).toBe(ReservationStatus.DISPATCHED);

    const { getInventoryBySku } = await import('../../src/services/inventoryService.js');
    const inventory = await getInventoryBySku('TSH-WHT-M-001');
    expect(inventory.quantity_reserved).toBe(0);
    expect(inventory.quantity_available).toBe(before.quantityOnHand - 25);
  });

  it('AC3: increases stock and saves a movement when a returned product is registered', async () => {
    const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'PHC-BLK-IP15-001' } });

    const result = await recordReturnReceipt(
      {
        sku: 'PHC-BLK-IP15-001',
        quantity: 3,
        returnId: 'return-456',
        idempotencyKey: 'return:return-456',
      },
      prisma,
    );

    expect(result.applied).toBe(true);
    expect(result.quantity_on_hand).toBe(before.quantityOnHand + 3);
    expect(result.movement).toMatchObject({
      sku: 'PHC-BLK-IP15-001',
      movement_type: MovementType.RETURN_RECEIPT,
      quantity_delta: 3,
      reference_id: 'return-456',
      reason: 'Return received (return-456)',
    });
  });

  it('skips duplicate movements with the same idempotency key without changing stock twice', async () => {
    const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });

    const first = await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 40,
        restockOrderId: 'restock-dup',
        idempotencyKey: 'restock:dup-key',
      },
      prisma,
    );
    const second = await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 40,
        restockOrderId: 'restock-dup',
        idempotencyKey: 'restock:dup-key',
      },
      prisma,
    );

    expect(first.applied).toBe(true);
    expect(second.applied).toBe(false);
    expect(second.quantity_on_hand).toBe(before.quantityOnHand + 40);
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-WHT-330ML-001' } })).toBe(1);
  });

  it('AC4: lists movements for a SKU with type, quantity, reason and time', async () => {
    await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 50,
        restockOrderId: 'restock-10',
        idempotencyKey: 'k1',
      },
      prisma,
    );
    await recordBlanksShipped(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 10,
        orderId: 'order-10',
        idempotencyKey: 'k2',
      },
      prisma,
    );

    const listed = await listStockMovements('MUG-WHT-330ML-001', { page: 1, pageSize: 25 }, prisma);

    expect(listed.total).toBe(2);
    expect(listed.data).toHaveLength(2);
    for (const entry of listed.data) {
      expect(entry.movement_type).toBeDefined();
      expect(typeof entry.quantity_delta).toBe('number');
      expect(entry.reason).toContain(entry.reference_id);
      expect(Number.isNaN(Date.parse(entry.created_at))).toBe(false);
    }
  });

  it('rejects unknown SKUs and non-positive quantities', async () => {
    await expect(
      recordRestockDelivery(
        { sku: 'NOPE-999', quantity: 5, restockOrderId: 'r1', idempotencyKey: 'k-nope' },
        prisma,
      ),
    ).rejects.toThrow(NotFoundError);

    expect(() =>
      recordBlanksShipped(
        { sku: 'MUG-WHT-330ML-001', quantity: 0, orderId: 'o1', idempotencyKey: 'k-zero' },
        prisma,
      ),
    ).toThrow(ValidationError);
  });

  it('refuses movements that would make stock negative, keeps stock unchanged, and logs the reason', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 2 },
    });
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      recordBlanksShipped(
        { sku: 'MUG-WHT-330ML-001', quantity: 3, orderId: 'ord-neg', idempotencyKey: 'k-neg' },
        prisma,
      ),
    ).rejects.toThrow(BusinessRuleError);

    const after = await prisma.inventoryItem.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(after.quantityOnHand).toBe(2);
    expect(await prisma.stockMovement.count({ where: { sku: 'MUG-WHT-330ML-001' } })).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('MUG-WHT-330ML-001'));
    warnSpy.mockRestore();
  });

  it('US-WH-17 AC1 & US-WH-05 AC1/AC3: saves a contract-valid stock.level_changed event in outbox in the same transaction', async () => {
    const orderId = randomUUID();
    const now = new Date();
    await prisma.seasonalThreshold.create({
      data: {
        sku: 'TSH-WHT-M-001',
        label: 'Peak season',
        minStockLevel: 40,
        batchSize: 300,
        startDate: new Date(now.getTime() - 24 * 60 * 60 * 1000),
        endDate: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
    });
    await prisma.stockReservation.create({
      data: {
        orderId,
        sku: 'TSH-WHT-M-001',
        quantity: 20,
        priorityTier: 'B2B',
        status: ReservationStatus.ACTIVE,
      },
    });

    await recordBlanksShipped(
      { sku: 'TSH-WHT-M-001', quantity: 20, orderId, idempotencyKey: `ship:${orderId}:TSH-WHT-M-001` },
      prisma,
    );

    const outboxRows = await prisma.outboxEvent.findMany();
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].eventType).toBe(RoutingKey.STOCK_LEVEL_CHANGED);
    expect(outboxRows[0].correlationId).toBe(orderId);
    expect(outboxRows[0].publishedAt).toBeNull();

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));

    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_LEVEL_CHANGED,
      expect.objectContaining({
        correlation_id: orderId,
        data: expect.objectContaining({
          sku: 'TSH-WHT-M-001',
          quantity_on_hand: 60,
          quantity_reserved: 0,
          quantity_available: 60,
          reorder_point: 40,
          quantity_delta: -20,
        }),
      }),
    );
  });

  it('US-WH-05 AC2: publishes 50 stock changes through OutboxRelay within 5 seconds', async () => {
    const start = Date.now();
    for (let i = 1; i <= 50; i++) {
      await recordRestockDelivery(
        {
          sku: 'MUG-WHT-330ML-001',
          quantity: 1,
          restockOrderId: randomUUID(),
          idempotencyKey: `bulk-restock-${i}`,
        },
        prisma,
      );
    }

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    const published = await relay.runOnce();
    const elapsedMs = Date.now() - start;

    expect(published).toBe(50);
    expect(elapsedMs).toBeLessThan(5000);
    expect(sender.send).toHaveBeenCalledTimes(50);
    expect(await prisma.outboxEvent.count({ where: { publishedAt: null } })).toBe(0);
  });

  it('allows positive restock movements even when stock is below reserved, while refusing negative ones', async () => {
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 4 },
    });
    await prisma.stockReservation.create({
      data: {
        orderId: randomUUID(),
        sku: 'MUG-WHT-330ML-001',
        quantity: 10,
        priorityTier: 'B2C',
        status: ReservationStatus.ACTIVE,
      },
    });
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      recordBlanksShipped(
        { sku: 'MUG-WHT-330ML-001', quantity: 1, orderId: randomUUID(), idempotencyKey: 'k-below-res-neg' },
        prisma,
      ),
    ).rejects.toThrow(BusinessRuleError);

    const restock = await recordRestockDelivery(
      {
        sku: 'MUG-WHT-330ML-001',
        quantity: 3,
        restockOrderId: randomUUID(),
        idempotencyKey: 'k-below-res-pos',
      },
      prisma,
    );

    expect(restock.applied).toBe(true);
    expect(restock.quantity_on_hand).toBe(7);

    const outbox = await prisma.outboxEvent.findMany();
    expect(outbox).toHaveLength(1);
    const payload = JSON.parse(outbox[0].payload) as {
      data: { quantity_on_hand: number; quantity_reserved: number; quantity_available: number };
    };
    expect(payload.data.quantity_on_hand).toBe(7);
    expect(payload.data.quantity_reserved).toBe(10);
    expect(payload.data.quantity_available).toBe(0);

    warnSpy.mockRestore();
  });
});
