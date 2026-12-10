/**
 * Integration tests for US-CT-24: restock orders of the Warehouse at Hong Kong Novelty Goods.
 *
 * Runs against a real SQLite database in `data/test-restock.sqlite`.
 *
 * @module tests/restock
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from './helpers/testDatabase.js';
import { envelope, OCCURRED_AT } from './helpers/events.js';

createTestDatabase('test-restock');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** Restock events use the restock order id as correlation_id. */
const RESTOCK_ORDER_ID = '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24';

/** A restock.ordered event for 500 mugs, complete as in products/api-message-design.md. */
const restockOrdered = (quantityOrdered = 500) =>
  envelope(
    'restock.ordered',
    {
      restock_order_id: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantity_ordered: quantityOrdered,
      trigger_type: 'AUTOMATIC',
      requested_delivery_date: '2026-12-10T14:03:00Z',
    },
    'WAREHOUSE',
    RESTOCK_ORDER_ID,
  );

/** The test restock order as saved. */
const savedRestock = () => prisma.restockOrder.findUnique({ where: { restockOrderId: RESTOCK_ORDER_ID } });

beforeEach(async () => {
  await prisma.orderEvent.deleteMany();
  await prisma.restockOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-24 AC1: the Warehouse publishes a restock order. */
describe('restock.ordered', () => {
  it('AC1: saves the restock order with its SKU, quantity and status ORDERED', async () => {
    await handleEvent(restockOrdered());

    expect(await savedRestock()).toEqual({
      restockOrderId: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantityOrdered: 500,
      status: 'ORDERED',
      // Hong Kong Novelty Goods has not confirmed it yet
      expectedDeliveryDate: null,
      lastUpdatedAt: new Date(OCCURRED_AT),
    });
  });

  it('keeps the saved restock order when the same restock order arrives again', async () => {
    await handleEvent(restockOrdered(500));

    // A new event_id, so handleEvent doesn't skip it as an already processed event
    await handleEvent(restockOrdered(999));

    expect(await prisma.restockOrder.findMany()).toEqual([expect.objectContaining({ quantityOrdered: 500 })]);
  });

  it('saves nothing for a restock order without a quantity', async () => {
    const event = restockOrdered();
    delete event.data.quantity_ordered;

    await expect(handleEvent(event)).rejects.toThrow();

    expect(await prisma.restockOrder.count()).toBe(0);
  });
});
