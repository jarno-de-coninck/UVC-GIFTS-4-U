/**
 * Integration tests for US-CT-04: stock events from the Warehouse.
 *
 * Runs against a real SQLite database in `data/test-stock-events.sqlite`.
 *
 * @module tests/stockEvents
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-stock-events');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** The test order. */
const findOrder = () => prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });

beforeEach(async () => {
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
});
