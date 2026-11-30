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

/** An order.received event as described in products/api-message-design.md. */
const event = {
  data: { order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', order_number: 'G4U-2026-000123', customer_type: 'B2B' },
} as const;

/** Tests for US-CT-03: an order.received event saves a new tracked order. */
describe('handleOrderReceived', () => {
  it('AC1: saves a new order with its order number and status ORDER_RECEIVED', async () => {
    await handleOrderReceived(event);

    expect(await prisma.trackedOrder.findMany()).toEqual([
      expect.objectContaining({
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        orderNumber: 'G4U-2026-000123',
        currentStatus: 'ORDER_RECEIVED',
      }),
    ]);
  });

  it('AC2: saves the customer type of the order', async () => {
    await handleOrderReceived(event);

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: event.data.order_id } })).toMatchObject({
      customerType: 'B2B',
    });
  });
});
