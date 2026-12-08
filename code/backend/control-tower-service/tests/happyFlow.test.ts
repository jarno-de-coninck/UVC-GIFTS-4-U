/**
 * Integration tests for US-CT-07: the order status follows the happy flow.
 *
 * Runs against a real SQLite database in `data/test-happy-flow.sqlite`.
 *
 * @module tests/happyFlow
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-happy-flow');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** The status of the test order. */
const statusOfOrder = async () => (await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } }))?.currentStatus;

beforeEach(async () => {
  await clearOrders(prisma);
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-07: the status only moves forward through the happy flow. */
describe('happy flow', () => {
  it('AC3: a late stock.reserved keeps the status printing, and is still saved in the event log', async () => {
    await handleEvent(envelope('print.started', { order_id: ORDER_ID }, 'PRINTZ'));
    const late = envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE');

    await handleEvent(late);

    expect(await statusOfOrder()).toBe('PRINTING');
    expect(await prisma.orderEvent.findUnique({ where: { eventId: late.event_id } })).not.toBeNull();
  });
});
