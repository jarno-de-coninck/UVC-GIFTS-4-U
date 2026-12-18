/**
 * Integration tests for the /stock routes: stock.level_changed and order events in, API response out.
 *
 * Runs against a real SQLite database in `data/test-stock-api.sqlite`.
 *
 * @module tests/routes/stock
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, OCCURRED_AT } from '../helpers/events.js';

createTestDatabase('test-stock-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { handleOrderReceived } = await import('../../src/handleOrderReceived.js');
const { app } = await import('../../src/app.js');

/** Stock events are not about an order, so they get their own correlation id. */
const STOCK_CORRELATION_ID = '6d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a';

/** Sends a stock.level_changed for one SKU, as in products/api-message-design.md, with a reorder point of 100 unless given. */
const stockLevel = (sku: string, productName: string, available: number, reorderPoint = 100) =>
  handleEvent(
    envelope(
      'stock.level_changed',
      {
        sku,
        product_name: productName,
        quantity_on_hand: available,
        quantity_reserved: 0,
        quantity_available: available,
        reorder_point: reorderPoint,
        physical_store_stock: 0,
        quantity_delta: -1,
      },
      'WAREHOUSE',
      STOCK_CORRELATION_ID,
    ),
  );

/** Saves a received order with one product per given SKU: a normal B2C order unless given. */
const receiveOrder = (
  orderId: string,
  orderNumber: string,
  skus: string[],
  customerType: 'B2B' | 'B2C' = 'B2C',
  isPriority = false,
) =>
  handleOrderReceived(
    {
      order_id: orderId,
      order_number: orderNumber,
      customer_type: customerType,
      is_priority: isPriority,
      items: skus.map((sku) => ({ order_item_id: randomUUID(), sku, quantity: 1 })),
      promised_delivery_date: '2026-12-02T17:00:00Z',
      placed_at: OCCURRED_AT,
    },
    new Date(OCCURRED_AT),
  );

beforeEach(async () => {
  // Also clears the event log
  await clearOrders(prisma);
  await prisma.stockSnapshot.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-22: the stock card gets its stock from GET /stock. */
describe('GET /stock', () => {
  it('US-CT-22 AC1: returns one StockItem per SKU with its current stock, sorted by SKU', async () => {
    await stockLevel('TSH-WHT-M-001', 'T-shirt', 540);
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 48);

    const res = await request(app).get('/stock');

    expect(res.status).toBe(200);
    // objectContaining: AC2 and AC3 add fields to StockItem without breaking this test
    expect(res.body.data).toEqual([
      expect.objectContaining({ sku: 'MUG-WHT-330ML-001', product_name: 'Mug', current_stock: 48 }),
      expect.objectContaining({ sku: 'TSH-WHT-M-001', product_name: 'T-shirt', current_stock: 540 }),
    ]);
  });

  it('US-CT-22 AC2: returns the reorder point of every SKU', async () => {
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 48, 20);
    await stockLevel('TSH-WHT-M-001', 'T-shirt', 540, 150);

    const res = await request(app).get('/stock');

    expect(res.body.data).toEqual([
      expect.objectContaining({ sku: 'MUG-WHT-330ML-001', reorder_point: 20 }),
      expect.objectContaining({ sku: 'TSH-WHT-M-001', reorder_point: 150 }),
    ]);
  });

  it('US-CT-22 AC3: marks an SKU below its reorder point as a stock risk, and one at or above it not', async () => {
    await stockLevel('CAP-RED-OS-001', 'Cap', 21, 20);
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 19, 20);
    await stockLevel('TSH-WHT-M-001', 'T-shirt', 20, 20);

    const res = await request(app).get('/stock');

    expect(res.body.data).toEqual([
      expect.objectContaining({ sku: 'CAP-RED-OS-001', is_stock_risk: false }),
      expect.objectContaining({ sku: 'MUG-WHT-330ML-001', is_stock_risk: true }),
      // Exactly at the reorder point is not below it
      expect.objectContaining({ sku: 'TSH-WHT-M-001', is_stock_risk: false }),
    ]);
  });

  it('US-CT-22 AC3: marks an SKU that is out of stock as a stock risk', async () => {
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 0, 20);

    const res = await request(app).get('/stock');

    expect(res.body.data).toEqual([expect.objectContaining({ sku: 'MUG-WHT-330ML-001', is_stock_risk: true })]);
  });

  it('US-CT-22 AC3: never marks an SKU with reorder point 0, because it never runs low', async () => {
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 0, 0);

    const res = await request(app).get('/stock');

    expect(res.body.data).toEqual([expect.objectContaining({ sku: 'MUG-WHT-330ML-001', is_stock_risk: false })]);
  });

  it('returns the asked page with the total of all SKUs', async () => {
    await stockLevel('MUG-WHT-330ML-001', 'Mug', 48);
    await stockLevel('TSH-WHT-M-001', 'T-shirt', 540);

    const res = await request(app).get('/stock?page=2&page_size=1');

    expect(res.body).toEqual({
      data: [expect.objectContaining({ sku: 'TSH-WHT-M-001' })],
      page: 2,
      page_size: 1,
      total: 2,
    });
  });
});

/** Tests for US-CT-23: the stock card gets the orders that wait for a short SKU from GET /stock/:sku/affected-orders. */
describe('GET /stock/:sku/affected-orders', () => {
  const MUG_ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';

  it('AC1: returns the received orders with an item of this SKU, also in the total', async () => {
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000123', ['MUG-WHT-330ML-001', 'TSH-WHT-M-001']);
    await receiveOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', ['TSH-WHT-M-001']);

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: [expect.objectContaining({ order_number: 'G4U-2026-000123', current_status: 'ORDER_RECEIVED' })],
      total: 1,
    });
  });

  it('AC1: leaves out an order that already has its stock reserved, because the short SKU no longer holds it up', async () => {
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000123', ['MUG-WHT-330ML-001']);
    await handleEvent(envelope('stock.reserved', {}, 'WAREHOUSE', MUG_ORDER_ID));

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders');

    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it('AC1: returns an order with the SKU on two items once', async () => {
    // Two mugs with a different print
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000123', ['MUG-WHT-330ML-001', 'MUG-WHT-330ML-001']);

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders');

    expect(res.body).toMatchObject({ data: [expect.objectContaining({ order_number: 'G4U-2026-000123' })], total: 1 });
  });

  it('AC1: returns an empty list for an SKU without orders', async () => {
    const res = await request(app).get('/stock/CAP-RED-OS-001/affected-orders');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it('AC2: returns the order number, customer type and promised delivery date of every order', async () => {
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000123', ['MUG-WHT-330ML-001']);

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders');

    expect(res.body.data[0]).toMatchObject({
      order_number: 'G4U-2026-000123',
      customer_type: 'B2C',
      promised_delivery_date: '2026-12-02T17:00:00.000Z',
    });
  });

  it('AC3: lists B2B orders above B2C orders, also above a B2C priority order', async () => {
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000123', ['MUG-WHT-330ML-001']);
    await receiveOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', ['MUG-WHT-330ML-001'], 'B2C', true);
    await receiveOrder('9e4f1b22-6c3d-4a7e-9b2c-3e5d7f9a1b23', 'G4U-2026-000125', ['MUG-WHT-330ML-001'], 'B2B');

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders');

    // Within B2C the overview's order still holds: the priority order first, although its number is higher
    expect(res.body.data.map((order: { order_number: string }) => order.order_number)).toEqual([
      'G4U-2026-000125',
      'G4U-2026-000124',
      'G4U-2026-000123',
    ]);
  });

  it('returns the asked page, sorted by order number, with the total of all affected orders', async () => {
    await receiveOrder(MUG_ORDER_ID, 'G4U-2026-000125', ['MUG-WHT-330ML-001']);
    await receiveOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', ['MUG-WHT-330ML-001']);

    const res = await request(app).get('/stock/MUG-WHT-330ML-001/affected-orders?page=2&page_size=1');

    expect(res.body).toEqual({
      data: [expect.objectContaining({ order_number: 'G4U-2026-000125' })],
      page: 2,
      page_size: 1,
      total: 2,
    });
  });
});
