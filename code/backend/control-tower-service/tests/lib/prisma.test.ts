/**
 * Integration tests for the `tracked_order`, `partner`, `order_event`, `order_exception`, `stock_snapshot` and `restock_overview` tables, through the Prisma client in `lib/prisma.ts`.
 *
 * Runs against a real SQLite database in `data/test-prisma.sqlite`, created fresh
 * from the migrations, so the tests never touch the development database.
 *
 * @module tests/lib/prisma
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import type { OrderStatus } from '../../src/generated/prisma/enums.js';

createTestDatabase('test-prisma');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for saving orders in the tracked_order table. */
describe('tracked_order', () => {
  it('saves an order with its order number, customer type, status and promised delivery date', async () => {
    await prisma.trackedOrder.create({
      data: {
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        orderNumber: 'G4U-2026-000123',
        customerType: 'B2C',
        currentStatus: 'ORDER_RECEIVED',
        promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
      },
    });

    const saved = await prisma.trackedOrder.findUnique({ where: { orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21' } });

    expect(saved).toEqual({
      orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
      orderNumber: 'G4U-2026-000123',
      customerType: 'B2C',
      // Filled by its default: not a priority order
      isPriority: false,
      currentStatus: 'ORDER_RECEIVED',
      promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
      // Both filled by their default, the time of saving
      placedAt: expect.any(Date),
      lastUpdatedAt: expect.any(Date),
      responsiblePartnerId: null,
      // Empty until the employee saves a note (US-CT-21 AC8)
      notes: null,
      isFlagged: false,
    });
  });

  it('rejects a second order with the same order number', async () => {
    const order = {
      orderNumber: 'G4U-2026-000123',
      customerType: 'B2C',
      currentStatus: 'ORDER_RECEIVED',
      promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
    } as const;
    await prisma.trackedOrder.create({ data: { ...order, orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21' } });

    await expect(
      prisma.trackedOrder.create({ data: { ...order, orderId: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('US-CT-07 AC1: rejects a status outside the happy flow and saves nothing', async () => {
    // TypeScript already refuses this status, so it goes in as a plain string: the test checks that Prisma refuses it too
    const unknownStatus: string = 'CANCELLED';

    await expect(
      prisma.trackedOrder.create({
        data: {
          orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
          orderNumber: 'G4U-2026-000123',
          customerType: 'B2C',
          currentStatus: unknownStatus as OrderStatus,
          promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
        },
      }),
    ).rejects.toThrow(/currentStatus/);
    expect(await prisma.trackedOrder.count()).toBe(0);
  });

  it('links an order to its responsible partner by name', async () => {
    await prisma.trackedOrder.create({
      data: {
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        orderNumber: 'G4U-2026-000123',
        customerType: 'B2C',
        currentStatus: 'ORDER_RECEIVED',
        promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
        responsiblePartner: { connect: { name: 'DHL' } },
      },
    });

    const saved = await prisma.trackedOrder.findUnique({
      where: { orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21' },
      include: { responsiblePartner: true },
    });

    expect(saved?.responsiblePartner?.name).toBe('DHL');
  });
});

/** Tests for the partner table. */
describe('partner', () => {
  afterEach(async () => {
    await prisma.partner.deleteMany({ where: { name: 'TEST_PARTNER' } });
  });

  it('rejects a second partner with the same name', async () => {
    await prisma.partner.create({ data: { partnerId: '1d6f0c7e-2a4b-4c8d-9e0f-1a2b3c4d5e6f', name: 'TEST_PARTNER' } });

    await expect(
      prisma.partner.create({ data: { partnerId: '2e7a1d8f-3b5c-4d9e-8f1a-2b3c4d5e6f7a', name: 'TEST_PARTNER' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('contains the six partners from the shared event contract', async () => {
    const partners = await prisma.partner.findMany({ orderBy: { name: 'asc' } });

    expect(partners.map((partner) => partner.name)).toEqual([
      'CONTROL_TOWER', 'DHL', 'HK_EXPORT', 'PRINTZ', 'WAREHOUSE', 'WEBSHOP',
    ]);
  });
});

/** Tests for the order_event table. */
describe('order_event', () => {
  it('saves an event that is not about a known order, e.g. a restock', async () => {
    await prisma.orderEvent.create({
      data: {
        eventId: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
        eventType: 'restock.ordered',
        category: 'RESTOCK',
        payload: { restock_order_id: '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24', sku: 'MUG-WHT-330ML-001' },
        occurredAt: new Date('2026-11-26T14:03:02Z'),
        partner: { connect: { name: 'WAREHOUSE' } },
      },
    });

    expect(await prisma.orderEvent.findUnique({ where: { eventId: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11' } })).toMatchObject({
      orderId: null,
      eventType: 'restock.ordered',
      category: 'RESTOCK',
      // Saved as JSON, so it comes back as an object
      payload: { restock_order_id: '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24', sku: 'MUG-WHT-330ML-001' },
    });
  });
});

/** Tests for the order_exception table. */
describe('order_exception', () => {
  it('saves an exception on an order, open until resolved', async () => {
    await prisma.trackedOrder.create({
      data: {
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        orderNumber: 'G4U-2026-000123',
        customerType: 'B2C',
        currentStatus: 'PRINTING',
        promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
        exceptions: {
          create: { exceptionType: 'MACHINE_BREAKDOWN', reason: 'Press 2 broke down', createdAt: new Date('2026-11-27T10:00:00Z') },
        },
      },
    });

    expect(await prisma.orderException.findMany()).toEqual([
      expect.objectContaining({ exceptionType: 'MACHINE_BREAKDOWN', followUpStatus: 'OPEN', resolvedAt: null }),
    ]);
  });
});

/** Tests for the stock_snapshot table. */
describe('stock_snapshot', () => {
  it('saves the stock level of a SKU', async () => {
    await prisma.stockSnapshot.deleteMany();
    const snapshot = {
      sku: 'MUG-WHT-330ML-001',
      productName: 'Printed mug',
      currentStock: 12,
      reorderPoint: 20,
      lastUpdatedAt: new Date('2026-11-26T14:03:00Z'),
    };

    await prisma.stockSnapshot.create({ data: snapshot });

    expect(await prisma.stockSnapshot.findUnique({ where: { sku: 'MUG-WHT-330ML-001' } })).toEqual(snapshot);
  });
});

/** Tests for the restock_overview table. */
describe('restock_overview', () => {
  it('saves a restock order with its SKU, quantity and status', async () => {
    await prisma.restockOrder.deleteMany();
    const restock = {
      restockOrderId: '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24',
      // A SKU without a stock level: restock orders don't depend on stock_snapshot
      sku: 'CAP-RED-OS-001',
      quantityOrdered: 500,
      status: 'ORDERED',
      // Not confirmed yet, so no expected delivery date
      expectedDeliveryDate: null,
      delayReason: null,
      lastUpdatedAt: new Date('2026-11-26T14:03:02Z'),
    } as const;

    await prisma.restockOrder.create({ data: restock });

    expect(await prisma.restockOrder.findUnique({ where: { restockOrderId: restock.restockOrderId } })).toEqual(restock);
  });
});
