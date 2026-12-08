/**
 * Integration tests for US-CT-04: stock events from the Warehouse.
 *
 * Runs against a real SQLite database in `data/test-stock-events.sqlite`.
 *
 * @module tests/stockEvents
 */
import { describe, it, expect, jest, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID, OCCURRED_AT } from './helpers/events.js';

createTestDatabase('test-stock-events');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** The test order, with its responsible partner. */
const findOrder = () =>
  prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID }, include: { responsiblePartner: true } });

/** Stock events are not about an order, so they get their own correlation id. */
const STOCK_CORRELATION_ID = '6d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a';

/** The data of a stock.level_changed event for a mug, as in products/api-message-design.md. */
const stockLevel = (available: number) => ({
  sku: 'MUG-WHT-330ML-001',
  product_name: 'Printed mug',
  quantity_on_hand: available + 5,
  quantity_reserved: 5,
  quantity_available: available,
  reorder_point: 20,
  physical_store_stock: 3,
  quantity_delta: -1,
});

beforeEach(async () => {
  await prisma.stockSnapshot.deleteMany();
  await clearOrders(prisma);
  // Every test starts with one received order
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-04: the Warehouse moves an order along with its stock events. */
describe('stock events', () => {
  it('AC1: stock.reserved changes the status to STOCK_RESERVED', async () => {
    await handleEvent(envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE'));

    expect((await findOrder())?.currentStatus).toBe('STOCK_RESERVED');
  });

  it('AC2: stock.out_of_stock is stored on the order with its SKU', async () => {
    // Complete as in the contract (products/api-message-design.md), because Epic C reads the exception part
    const data = {
      order_id: ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantity_requested: 25,
      quantity_available: 0,
      exception: { exception_type: 'OUT_OF_STOCK', problem_dimension: 'QUANTITY', reason: 'Not enough mugs' },
    };
    const event = envelope('stock.out_of_stock', data, 'WAREHOUSE');

    await handleEvent(event);

    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({
      orderId: ORDER_ID,
      payload: { sku: 'MUG-WHT-330ML-001' },
    });
  });

  it('AC3: stock.level_changed saves the stock level of the SKU', async () => {
    await handleEvent(envelope('stock.level_changed', stockLevel(12), 'WAREHOUSE', STOCK_CORRELATION_ID));

    expect(await prisma.stockSnapshot.findUnique({ where: { sku: 'MUG-WHT-330ML-001' } })).toMatchObject({
      productName: 'Printed mug',
      currentStock: 12,
      reorderPoint: 20,
      lastUpdatedAt: new Date(OCCURRED_AT),
    });
  });

  it('AC3: a later stock.level_changed updates the same SKU', async () => {
    await handleEvent(envelope('stock.level_changed', stockLevel(12), 'WAREHOUSE', STOCK_CORRELATION_ID));
    await handleEvent({
      ...envelope('stock.level_changed', stockLevel(11), 'WAREHOUSE', STOCK_CORRELATION_ID),
      occurred_at: '2026-11-26T15:00:00Z',
    });

    expect(await prisma.stockSnapshot.findMany()).toEqual([
      expect.objectContaining({ sku: 'MUG-WHT-330ML-001', currentStock: 11 }),
    ]);
  });

  it('AC3: keeps the newer stock level when an older stock.level_changed arrives late', async () => {
    await handleEvent({
      ...envelope('stock.level_changed', stockLevel(11), 'WAREHOUSE', STOCK_CORRELATION_ID),
      occurred_at: '2026-11-26T15:00:00Z',
    });

    // Happened before the event above, but arrives after it
    await handleEvent(envelope('stock.level_changed', stockLevel(12), 'WAREHOUSE', STOCK_CORRELATION_ID));

    expect(await prisma.stockSnapshot.findUnique({ where: { sku: 'MUG-WHT-330ML-001' } })).toMatchObject({
      currentStock: 11,
      lastUpdatedAt: new Date('2026-11-26T15:00:00Z'),
    });
  });

  it('AC4: print.requested changes the status to SENT_TO_PRINT and the partner to PRINTZ', async () => {
    await handleEvent(envelope('print.requested', { order_id: ORDER_ID }, 'WAREHOUSE'));

    expect(await findOrder()).toMatchObject({ currentStatus: 'SENT_TO_PRINT', responsiblePartner: { name: 'PRINTZ' } });
  });

  it('AC5: a stock event for an unknown order creates no order and logs a warning', async () => {
    // mockImplementation keeps the warning out of the test output
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    const event = envelope('stock.reserved', { order_id: unknownOrderId }, 'WAREHOUSE', unknownOrderId);

    await handleEvent(event);

    // Only the order from beforeEach
    expect(await prisma.trackedOrder.count()).toBe(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(unknownOrderId));
    // Still in the event log, without an order
    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({ orderId: null });
    warn.mockRestore();
  });
});
