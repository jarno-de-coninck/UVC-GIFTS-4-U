/**
 * Integration tests for {@link handleOrderReceived}: event in, tracked order saved.
 *
 * Runs against a real SQLite database in `data/test-order-received.sqlite`.
 *
 * @module tests/handleOrderReceived
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from './helpers/testDatabase.js';

createTestDatabase('test-order-received');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleOrderReceived } = await import('../src/handleOrderReceived.js');

beforeEach(async () => {
  await prisma.trackedOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-03 AC1: an order.received event saves a new order with its order number and status. */
describe('handleOrderReceived', () => {
  it('saves a new order with its order number and status ORDER_RECEIVED', async () => {
    await handleOrderReceived({
      data: { order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', order_number: 'G4U-2026-000123' },
    });

    expect(await prisma.trackedOrder.findMany()).toEqual([
      { orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', orderNumber: 'G4U-2026-000123', currentStatus: 'ORDER_RECEIVED' },
    ]);
  });
});
