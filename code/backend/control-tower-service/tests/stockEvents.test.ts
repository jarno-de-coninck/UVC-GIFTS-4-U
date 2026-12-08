/**
 * Integration tests for US-CT-04: stock events from the Warehouse.
 *
 * Runs against a real SQLite database in `data/test-stock-events.sqlite`.
 *
 * @module tests/stockEvents
 */
import { describe, it, expect, jest, beforeEach, afterAll } from '@jest/globals';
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
