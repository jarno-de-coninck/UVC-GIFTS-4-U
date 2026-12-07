/**
 * Integration tests for {@link handleEvent}: message in, database updated.
 *
 * Runs against a real SQLite database in `data/test-handle-event.sqlite`.
 *
 * @module tests/handleEvent
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-handle-event');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-03: every message goes through handleEvent. */
describe('handleEvent', () => {
  it('creates the order from an order.received event', async () => {
    await handleEvent(envelope('order.received', orderReceived));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toMatchObject({
      currentStatus: 'ORDER_RECEIVED',
    });
  });

  it('skips an event type without a handler', async () => {
    await expect(handleEvent(envelope('shipment.registered', {}, 'DHL'))).resolves.toBeUndefined();
  });
});
