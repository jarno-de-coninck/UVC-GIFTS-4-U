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

/** The test order, with its responsible partner. */
const findOrder = () =>
  prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID }, include: { responsiblePartner: true } });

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

  it('AC4: print.requested changes the status to SENT_TO_PRINT and the partner to PRINTZ', async () => {
    await handleEvent(envelope('print.requested', { order_id: ORDER_ID }, 'WAREHOUSE'));

    expect(await findOrder()).toMatchObject({ currentStatus: 'SENT_TO_PRINT', responsiblePartner: { name: 'PRINTZ' } });
  });
});
