import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

beforeAll(async () => {
  createTestDatabase('test-prisma');
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.restockOrder.deleteMany();
  await prisma.stockReservation.deleteMany();
  await prisma.seasonalThreshold.deleteMany();
  await prisma.inventoryItem.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('warehouse database schema', () => {
  it('stores an inventory item and its related ERD records', async () => {
    await prisma.inventoryItem.create({
      data: {
        sku: 'MUG-WHT-330ML-001',
        productName: 'Mug',
        quantityOnHand: 100,
        defaultReorderPoint: 25,
        defaultBatchSize: 50,
        physicalStoreStock: 20,
        physicalStoreMinStock: 10,
      },
    });

    await prisma.seasonalThreshold.create({
      data: {
        sku: 'MUG-WHT-330ML-001',
        label: 'Christmas 2026',
        minStockLevel: 60,
        batchSize: 100,
        startDate: new Date('2026-12-01T00:00:00Z'),
        endDate: new Date('2026-12-31T23:59:59Z'),
      },
    });

    await prisma.stockReservation.create({
      data: {
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        sku: 'MUG-WHT-330ML-001',
        quantity: 5,
        priorityTier: 'B2B',
      },
    });

    await prisma.restockOrder.create({
      data: {
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 50,
        triggerType: 'AUTOMATIC',
      },
    });

    await prisma.stockMovement.create({
      data: {
        sku: 'MUG-WHT-330ML-001',
        movementType: 'ORDER_RESERVATION',
        quantityDelta: -5,
        referenceId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        idempotencyKey: 'reserve:a3b1e6d0:MUG-WHT-330ML-001',
      },
    });

    await prisma.outboxEvent.create({
      data: {
        eventType: 'stock.reserved',
        correlationId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        payload: JSON.stringify({ sku: 'MUG-WHT-330ML-001', quantity: 5 }),
      },
    });

    const item = await prisma.inventoryItem.findUnique({
      where: { sku: 'MUG-WHT-330ML-001' },
      include: {
        seasonalThresholds: true,
        stockReservations: true,
        restockOrders: true,
        stockMovements: true,
      },
    });

    expect(item?.productName).toBe('Mug');
    expect(item?.seasonalThresholds).toHaveLength(1);
    expect(item?.stockReservations).toHaveLength(1);
    expect(item?.restockOrders).toHaveLength(1);
    expect(item?.stockMovements).toHaveLength(1);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });

  it('rejects duplicate idempotency keys in stock_movement', async () => {
    await prisma.inventoryItem.create({
      data: {
        sku: 'TSHIRT-001',
        productName: 'T-shirt',
        quantityOnHand: 50,
        defaultReorderPoint: 15,
        defaultBatchSize: 40,
        physicalStoreStock: 10,
        physicalStoreMinStock: 5,
      },
    });

    const movement = {
      sku: 'TSHIRT-001',
      movementType: 'RETURN_RECEIPT' as const,
      quantityDelta: 1,
      referenceId: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12',
      idempotencyKey: 'return:7c2e9a10:TSHIRT-001',
    };

    await prisma.stockMovement.create({ data: movement });

    await expect(prisma.stockMovement.create({ data: movement })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('US-WH-04 AC3: refuses negative stock values written directly to the database', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO inventory_item (
          sku, product_name, quantity_on_hand, default_reorder_point,
          default_batch_size, physical_store_stock, physical_store_min_stock, updated_at
        ) VALUES ('NEG-001', 'Invalid', -1, 10, 50, 5, 2, CURRENT_TIMESTAMP)
      `,
    ).rejects.toThrow(/CHECK constraint failed/i);

    await prisma.inventoryItem.create({
      data: {
        sku: 'MUG-WHT-330ML-001',
        productName: 'Mug',
        quantityOnHand: 2,
        defaultReorderPoint: 10,
        defaultBatchSize: 50,
        physicalStoreStock: 5,
        physicalStoreMinStock: 2,
      },
    });

    await expect(
      prisma.$executeRaw`UPDATE inventory_item SET quantity_on_hand = -1 WHERE sku = 'MUG-WHT-330ML-001'`,
    ).rejects.toThrow(/CHECK constraint failed/i);

    await expect(
      prisma.inventoryItem.update({
        where: { sku: 'MUG-WHT-330ML-001' },
        data: { quantityOnHand: -3 },
      }),
    ).rejects.toThrow(/CHECK constraint failed/i);

    // Zero stock is still allowed
    const zeroed = await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 0 },
    });
    expect(zeroed.quantityOnHand).toBe(0);
  });
});
