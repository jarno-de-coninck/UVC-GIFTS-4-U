/**
 * Integration tests for {@link handleOrderReceived}: event in, tracked order saved.
 *
 * Runs against a real SQLite database in `data/test-order-received.sqlite`.
 *
 * @module tests/handleOrderReceived
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from './helpers/testDatabase.js';
import { orderReceived, OCCURRED_AT } from './helpers/events.js';
import type { OrderReceived } from '../src/events.js';

createTestDatabase('test-order-received');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleOrderReceived } = await import('../src/handleOrderReceived.js');

beforeEach(async () => {
  // Items first, because they point to their order
  await prisma.trackedOrderItem.deleteMany();
  await prisma.trackedOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-03: an order.received event saves a new tracked order. */
describe('handleOrderReceived', () => {
  it('AC1: saves a new order with its order number and status ORDER_RECEIVED', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrder.findMany()).toEqual([
      expect.objectContaining({
        orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
        orderNumber: 'G4U-2026-000123',
        currentStatus: 'ORDER_RECEIVED',
      }),
    ]);
  });

  it('AC2: saves the customer type of the order', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: orderReceived.order_id } })).toMatchObject({
      customerType: 'B2B',
    });
  });

  it('AC2: saves one item per SKU in the order', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrderItem.findMany({ orderBy: { sku: 'asc' } })).toEqual([
      { id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', sku: 'TSH-BLK-L-001', quantity: 1 },
      { id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', sku: 'TSH-WHT-M-001', quantity: 2 },
    ]);
  });

  it('AC2: does not save the order if one of its items cannot be saved', async () => {
    // Two items with the same id: the second one can't be saved
    const item = { order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', sku: 'TSH-WHT-M-001', quantity: 1 };

    await expect(handleOrderReceived({ ...orderReceived, items: [item, item] }, new Date(OCCURRED_AT))).rejects.toThrow();

    expect(await prisma.trackedOrder.count()).toBe(0);
    expect(await prisma.trackedOrderItem.count()).toBe(0);
  });

  it('AC3: saves the promised delivery date of the order', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: orderReceived.order_id } })).toMatchObject({
      promisedDeliveryDate: new Date('2026-12-02T17:00:00Z'),
    });
  });

  it('AC4: sets the responsible partner of a new order to Warehouse', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    const order = await prisma.trackedOrder.findUnique({
      where: { orderId: orderReceived.order_id },
      include: { responsiblePartner: true },
    });

    expect(order?.responsiblePartner?.name).toBe('WAREHOUSE');
  });
});

/** Tests for US-CT-29: the lead time of an order starts when the customer placed it. */
describe('handleOrderReceived order date', () => {
  it('US-CT-29 AC1: saves placed_at as the order date, not the time of the event', async () => {
    await handleOrderReceived(orderReceived, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: orderReceived.order_id } })).toMatchObject({
      placedAt: new Date('2026-11-26T14:00:00Z'),
    });
  });
});

/** Tests for US-CT-14: the overview needs the priority of every order. */
describe('handleOrderReceived priority', () => {
  it.each<[OrderReceived['customer_type'], boolean]>([
    ['B2B', true],
    ['B2C', false],
  ])('US-CT-14 AC1: saves is_priority of a %s order as %s', async (customerType, isPriority) => {
    await handleOrderReceived({ ...orderReceived, customer_type: customerType, is_priority: isPriority }, new Date(OCCURRED_AT));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: orderReceived.order_id } })).toMatchObject({ isPriority });
  });
});
