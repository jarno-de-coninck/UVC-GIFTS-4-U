/**
 * Integration tests for the /orders routes: order received, API response out.
 *
 * Runs against a real SQLite database in `data/test-orders-api.sqlite`.
 *
 * @module tests/routes/orders
 */
import { randomUUID } from 'node:crypto';
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo, OCCURRED_AT, ORDER_ID } from '../helpers/events.js';
import { fakeConnection } from '../helpers/connection.js';
import { subscribe } from '../../src/lib/live.js';
import type { EventEnvelope, OrderReceived } from '../../src/events.js';

/** Fake mailer: records every email instead of sending it. */
const sendEmail = jest.fn<(to: string, subject: string, text: string) => Promise<void>>();
jest.unstable_mockModule('../../src/lib/mailer.js', () => ({ sendEmail }));

createTestDatabase('test-orders-api');

// Imported after the fake mailer and the test database, because they are used when these modules load
const { prisma } = await import('../../src/lib/prisma.js');
const { handleOrderReceived } = await import('../../src/handleOrderReceived.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** The data of an order.received event as described in products/api-message-design.md, with its own id and order number. */
const orderReceived = (orderId: string, orderNumber: string): OrderReceived => ({
  order_id: orderId,
  order_number: orderNumber,
  customer_type: 'B2C',
  is_priority: false,
  items: [],
  promised_delivery_date: '2026-12-02T17:00:00Z',
  placed_at: OCCURRED_AT,
});

/** Saves an order as if its order.received event happened at the time of every test event. */
const receiveOrder = (order: OrderReceived) => handleOrderReceived(order, new Date(OCCURRED_AT));

/** A B2B order, which is a priority order by default, with its own promised delivery date. */
const priorityOrder = (orderId: string, orderNumber: string, promisedDeliveryDate: string): OrderReceived => ({
  ...orderReceived(orderId, orderNumber),
  customer_type: 'B2B',
  is_priority: true,
  promised_delivery_date: promisedDeliveryDate,
});

/** The order numbers on the first page of GET /orders, with an optional filter like `?status=…`, in the order the overview lists them. */
const listedOrderNumbers = async (query = ''): Promise<string[]> => {
  const res = await request(app).get(`/orders${query}`);
  return res.body.data.map((order: { order_number: string }) => order.order_number);
};

/** PRINTZ reports at `occurredAt` that printing the order from beforeEach is delayed until `readyAt`. */
const printDelay = (occurredAt: string, readyAt: string) =>
  handleEvent({
    ...envelope(
      'print.delayed',
      { print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', order_id: ORDER_ID, is_reprint: false, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME', readyAt) },
      'PRINTZ',
    ),
    occurred_at: occurredAt,
  });

/**
 * DHL reports at `occurredAt` that the parcel of the order from beforeEach is delayed until `revisedDate`,
 * on the leg to the customer, where DHL's date is the delivery date (ShipmentBase in products/api-message-design.md).
 */
const dhlDelay = (occurredAt: string, exceptionType: 'CUSTOMS_DELAY' | 'VEHICLE_SHORTAGE' | 'STAFF_UNAVAILABLE', revisedDate: string) =>
  handleEvent({
    ...envelope(
      'shipment.delayed',
      {
        shipment_id: '6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d',
        tracking_number: 'JVGL0612345678',
        request_id: '1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b',
        leg: 'PRINTZ_TO_CUSTOMER',
        reference_type: 'ORDER',
        reference_id: ORDER_ID,
        is_redelivery: false,
        ...exceptionInfo(exceptionType, 'TIME', revisedDate),
      },
      'DHL',
    ),
    occurred_at: occurredAt,
  });

/** A return of the order from beforeEach, for the US-CT-12 tests. */
const RETURN_ID = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

beforeEach(async () => {
  // Also clears the event log, which the AC6 test writes to
  await clearOrders(prisma);
  // Every test starts with one received order
  await receiveOrder(orderReceived('a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', 'G4U-2026-000123'));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-01: the overview gets its orders from GET /orders. */
describe('GET /orders', () => {
  it('AC1: returns one TrackedOrder per order with its order number', async () => {
    const res = await request(app).get('/orders');

    expect(res.status).toBe(200);
    // objectContaining: every later AC adds a field to TrackedOrder without breaking this test
    expect(res.body.data).toEqual([
      expect.objectContaining({ order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', order_number: 'G4U-2026-000123' }),
    ]);
  });

  it('AC2: returns the customer type of every order', async () => {
    await receiveOrder({ ...orderReceived('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124'), customer_type: 'B2B', is_priority: true });

    const res = await request(app).get('/orders');

    // The B2B order first, because it is a priority order (US-CT-14 AC2)
    expect(res.body.data).toEqual([
      expect.objectContaining({ order_number: 'G4U-2026-000124', customer_type: 'B2B' }),
      expect.objectContaining({ order_number: 'G4U-2026-000123', customer_type: 'B2C' }),
    ]);
  });

  it('AC3: returns the SKU of every product in the order', async () => {
    await receiveOrder({
      ...orderReceived('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124'),
      items: [
        { order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', sku: 'TSH-WHT-M-001', quantity: 1 },
        { order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', sku: 'MUG-WHT-330ML-001', quantity: 1 },
      ],
    });

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      // The order from beforeEach has no products
      expect.objectContaining({ order_number: 'G4U-2026-000123', skus: [] }),
      expect.objectContaining({
        order_number: 'G4U-2026-000124',
        skus: expect.arrayContaining(['TSH-WHT-M-001', 'MUG-WHT-330ML-001']),
      }),
    ]);
  });

  it('AC4: returns the current status of every order', async () => {
    const res = await request(app).get('/orders');

    // ORDER_RECEIVED is the only status so far; the other happy flow statuses come with their events (US-CT-04 and later)
    expect(res.body.data).toEqual([expect.objectContaining({ order_number: 'G4U-2026-000123', current_status: 'ORDER_RECEIVED' })]);
  });

  it('AC5: returns the promised delivery date of every order', async () => {
    const res = await request(app).get('/orders');

    // An ISO 8601 string with milliseconds, as toISOString() writes it
    expect(res.body.data).toEqual([
      expect.objectContaining({ order_number: 'G4U-2026-000123', promised_delivery_date: '2026-12-02T17:00:00.000Z' }),
    ]);
  });

  it('AC6: returns the time of the last update of every order', async () => {
    // The envelope is about the order from beforeEach
    await handleEvent({ ...envelope('shipment.picked_up', { leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL'), occurred_at: '2026-11-29T09:00:00Z' });

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      expect.objectContaining({ order_number: 'G4U-2026-000123', last_updated_at: '2026-11-29T09:00:00.000Z' }),
    ]);
  });

  it('AC7: returns the responsible partner of every order', async () => {
    const res = await request(app).get('/orders');

    // A received order waits for the Warehouse
    expect(res.body.data).toEqual([
      expect.objectContaining({ order_number: 'G4U-2026-000123', responsible_partner: 'WAREHOUSE' }),
    ]);
  });

  it('AC8: leaves out a delivered order, also in the total', async () => {
    const deliveredOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await receiveOrder(orderReceived(deliveredOrderId, 'G4U-2026-000124'));
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL', deliveredOrderId));

    const res = await request(app).get('/orders');

    expect(res.body).toMatchObject({ data: [expect.objectContaining({ order_number: 'G4U-2026-000123' })], total: 1 });
  });

  it('AC8: still opens a delivered order on its detail page', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ current_status: 'DELIVERED' });
  });

  it('US-CT-11 AC8: lists a delivered order again while its return has no outcome, also in the total', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');
    expect(res.body).toMatchObject({ data: [expect.objectContaining({ order_number: 'G4U-2026-000123', current_status: 'DELIVERED' })], total: 1 });
  });

  it('US-CT-11 AC8: leaves the delivered order out again once the outcome of its return is agreed', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'));

    await handleEvent(envelope('return.resolved', { return_id: RETURN_ID, order_id: ORDER_ID, resolution: 'REFUND' }, 'WEBSHOP'));

    expect((await request(app).get('/orders')).body).toMatchObject({ data: [], total: 0 });
  });

  it('US-CT-09 AC1: returns the open exceptions of every order', async () => {
    // The order from beforeEach; LOST_PACKAGE is a quantity problem (products/api-message-design.md)
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      expect.objectContaining({ open_exceptions: [expect.objectContaining({ exception_type: 'LOST_PACKAGE' })] }),
    ]);
  });

  it('US-CT-09 AC1: leaves out resolved exceptions', async () => {
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED' } });

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([expect.objectContaining({ open_exceptions: [] })]);
  });

  it('US-CT-17 AC2: returns the revised delivery date of a delay next to the promised date', async () => {
    await handleEvent(
      envelope(
        'print.delayed',
        {
          print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09',
          order_id: ORDER_ID,
          is_reprint: false,
          ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME', '2026-12-03T12:00:00Z'),
        },
        'PRINTZ',
      ),
    );

    const res = await request(app).get('/orders');

    // The new ready date + 2 days of DHL transit; the promised date stays as it was
    expect(res.body.data).toEqual([
      expect.objectContaining({
        promised_delivery_date: '2026-12-02T17:00:00.000Z',
        open_exceptions: [expect.objectContaining({ exception_type: 'MACHINE_BREAKDOWN', revised_delivery_date: '2026-12-05T12:00:00.000Z' })],
      }),
    ]);
  });

  it('US-CT-17 AC2: returns no revised delivery date for an exception that is not a delay', async () => {
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      expect.objectContaining({ open_exceptions: [expect.objectContaining({ exception_type: 'LOST_PACKAGE', revised_delivery_date: null })] }),
    ]);
  });

  it('US-CT-17 AC4: lists the delays oldest first by event time, also when an older delay arrives late', async () => {
    // The newer delay arrives first, the older one after it
    await printDelay('2026-12-01T10:00:00Z', '2026-12-08T12:00:00Z');
    await printDelay('2026-11-30T10:00:00Z', '2026-12-04T12:00:00Z');

    const res = await request(app).get('/orders');

    // The overview shows the date of the last delay, so the newest one replaces the previous date (ready date + 2 days)
    expect(res.body.data[0].open_exceptions.map((issue: { revised_delivery_date: string }) => issue.revised_delivery_date)).toEqual([
      '2026-12-06T12:00:00.000Z',
      '2026-12-10T12:00:00.000Z',
    ]);
  });

  it('US-CT-18 AC5: lists the DHL delays oldest first by event time, also when an older delay arrives late', async () => {
    // The newer delay arrives first, the older one after it
    await dhlDelay('2026-12-01T10:00:00Z', 'STAFF_UNAVAILABLE', '2026-12-09T12:00:00Z');
    await dhlDelay('2026-11-30T10:00:00Z', 'CUSTOMS_DELAY', '2026-12-05T12:00:00Z');

    const res = await request(app).get('/orders');

    // The overview shows the last delay with a date, so the newest one replaces the previous date and reason.
    // DHL's date is already the delivery date: no transit days are added
    expect(res.body.data[0].open_exceptions).toEqual([
      expect.objectContaining({ exception_type: 'CUSTOMS_DELAY', revised_delivery_date: '2026-12-05T12:00:00.000Z' }),
      expect.objectContaining({ exception_type: 'STAFF_UNAVAILABLE', revised_delivery_date: '2026-12-09T12:00:00.000Z' }),
    ]);
  });

  it('US-CT-19 AC2: returns the SKU that is short with an out-of-stock issue', async () => {
    const outOfStock = { order_id: ORDER_ID, sku: 'TSH-WHT-M-001', quantity_requested: 2, quantity_available: 0 };
    await handleEvent(envelope('stock.out_of_stock', { ...outOfStock, ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') }, 'WAREHOUSE'));

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      expect.objectContaining({ open_exceptions: [expect.objectContaining({ exception_type: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' })] }),
    ]);
  });

  it('US-CT-19 AC2: returns no SKU for an issue that is not out of stock', async () => {
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([
      expect.objectContaining({ open_exceptions: [expect.objectContaining({ exception_type: 'LOST_PACKAGE', sku: null })] }),
    ]);
  });

  it('US-CT-10 AC4: returns the responsible partner of every open issue', async () => {
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    const res = await request(app).get('/orders');

    expect(res.body.data[0].open_exceptions).toEqual([expect.objectContaining({ exception_type: 'LOST_PACKAGE', responsible_partner: 'DHL' })]);
  });

  it('US-CT-10 AC4: returns the partner of each issue, also when another partner has the order now', async () => {
    const outOfStock = { order_id: ORDER_ID, sku: 'TSH-WHT-M-001', quantity_requested: 2, quantity_available: 0 };
    const printJob = { print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', order_id: ORDER_ID, is_reprint: false };
    // One after the other, so the issues are listed in this order
    const at = (event: EventEnvelope, occurredAt: string) => handleEvent({ ...event, occurred_at: occurredAt });
    await at(envelope('stock.out_of_stock', { ...outOfStock, ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') }, 'WAREHOUSE'), '2026-11-27T09:00:00Z');
    // The order moves on to PRINTZ, but the shortage stays the Warehouse's
    await at(envelope('print.requested', { order_id: ORDER_ID }, 'WAREHOUSE'), '2026-11-28T09:00:00Z');
    await at(envelope('print.delayed', { ...printJob, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ'), '2026-11-29T09:00:00Z');

    const res = await request(app).get('/orders');

    expect(res.body.data[0]).toMatchObject({ responsible_partner: 'PRINTZ' });
    expect(res.body.data[0].open_exceptions.map((issue: { responsible_partner: string }) => issue.responsible_partner)).toEqual([
      'WAREHOUSE',
      'PRINTZ',
    ]);
  });

  it('US-CT-10 AC5: returns null as the partner of an issue from a sender that is not a supply chain partner', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('WRONG_ADDRESS', 'QUALITY') }, 'WEBSHOP'));

      const res = await request(app).get('/orders');

      expect(res.body.data[0].open_exceptions).toEqual([expect.objectContaining({ exception_type: 'WRONG_ADDRESS', responsible_partner: null })]);
    } finally {
      warn.mockRestore();
    }
  });

  it('returns the first page of 25 orders when no page is asked for', async () => {
    const res = await request(app).get('/orders');

    expect(res.body).toMatchObject({ page: 1, page_size: 25, total: 1 });
  });

  it('returns the asked page, sorted by order number between orders with the same priority and date, with the total of all orders', async () => {
    await receiveOrder(orderReceived('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000125'));
    await receiveOrder(orderReceived('9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', 'G4U-2026-000124'));

    const res = await request(app).get('/orders?page=2&page_size=2');

    expect(res.body).toEqual({
      data: [expect.objectContaining({ order_id: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', order_number: 'G4U-2026-000125' })],
      page: 2,
      page_size: 2,
      total: 3,
    });
  });

  it('answers 400 VALIDATION_FAILED for a page that is not a positive whole number', async () => {
    const res = await request(app).get('/orders?page=0');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'page must be a positive whole number.' } });
  });

  it('US-CT-13 AC1: returns only the open orders with the asked status, also in the total', async () => {
    const reservedOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await receiveOrder(orderReceived(reservedOrderId, 'G4U-2026-000124'));
    await handleEvent(envelope('stock.reserved', {}, 'WAREHOUSE', reservedOrderId));

    const res = await request(app).get('/orders?status=STOCK_RESERVED');

    expect(res.body).toMatchObject({
      data: [expect.objectContaining({ order_number: 'G4U-2026-000124', current_status: 'STOCK_RESERVED' })],
      total: 1,
    });
  });

  it('US-CT-13 AC1: returns no orders for status DELIVERED while no delivered order has an open return', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    const res = await request(app).get('/orders?status=DELIVERED');

    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it('US-CT-13 AC1: answers 400 VALIDATION_FAILED for a status that does not exist', async () => {
    const res = await request(app).get('/orders?status=LOST');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringMatching(/^status must be one of ORDER_RECEIVED, /) });
  });

  it('US-CT-12 AC1: returns the current step of the return of an order', async () => {
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));
    await handleEvent(envelope('return.resolved', { return_id: RETURN_ID, order_id: ORDER_ID, resolution: 'REPRINT' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([expect.objectContaining({ latest_return: expect.objectContaining({ return_id: RETURN_ID, step: 'ASSESSED' }) })]);
  });

  it('US-CT-12 AC1: returns the newest return when an order has two', async () => {
    const newerReturnId = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));
    await handleEvent(envelope('return.resolved', { return_id: RETURN_ID, order_id: ORDER_ID, resolution: 'REPRINT' }, 'WEBSHOP'));
    // The customer returns the reprint too, a day later
    await handleEvent({
      ...envelope('return.requested', { return_id: newerReturnId, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'),
      occurred_at: '2026-11-27T10:00:00Z',
    });

    const res = await request(app).get('/orders');

    expect(res.body.data[0].latest_return).toMatchObject({ return_id: newerReturnId, step: 'REQUESTED' });
  });

  it('US-CT-12 AC1: always returns the same return when two were requested at the same moment', async () => {
    // Both at OCCURRED_AT. This id comes before RETURN_ID, but its return is saved second, so the order of saving can't pass the test
    const otherReturnId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));
    await handleEvent(envelope('return.requested', { return_id: otherReturnId, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');

    expect(res.body.data[0].latest_return).toMatchObject({ return_id: otherReturnId, step: 'REQUESTED' });
  });

  it('US-CT-12 AC2: returns the reason of the return', async () => {
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');

    expect(res.body.data[0].latest_return).toMatchObject({ return_id: RETURN_ID, reason: 'DAMAGED' });
  });

  it('US-CT-12 AC3: returns no outcome while it is not agreed yet', async () => {
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');

    expect(res.body.data[0].latest_return).toMatchObject({ return_id: RETURN_ID, outcome: null });
  });

  it('US-CT-12 AC3: returns the agreed outcome of the return', async () => {
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));
    await handleEvent(envelope('return.resolved', { return_id: RETURN_ID, order_id: ORDER_ID, resolution: 'REPLACEMENT' }, 'WEBSHOP'));

    const res = await request(app).get('/orders');

    expect(res.body.data[0].latest_return).toMatchObject({ return_id: RETURN_ID, outcome: 'REPLACEMENT' });
  });

  it('US-CT-12 AC2 and AC3: returns the reason and outcome of the newest return, not of an older one', async () => {
    const newerReturnId = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));
    await handleEvent(envelope('return.resolved', { return_id: RETURN_ID, order_id: ORDER_ID, resolution: 'REPRINT' }, 'WEBSHOP'));
    await handleEvent({
      ...envelope('return.requested', { return_id: newerReturnId, order_id: ORDER_ID, reason: 'DAMAGED' }, 'WEBSHOP'),
      occurred_at: '2026-11-27T10:00:00Z',
    });

    const res = await request(app).get('/orders');

    // Not the agreed reprint of the older return: nothing is agreed for the newer one yet
    expect(res.body.data[0].latest_return).toEqual({ return_id: newerReturnId, step: 'REQUESTED', reason: 'DAMAGED', outcome: null });
  });

  it('US-CT-12 AC4: returns no return for an order without one', async () => {
    const res = await request(app).get('/orders');

    expect(res.body.data).toEqual([expect.objectContaining({ latest_return: null })]);
  });

  it('US-CT-14 AC1: returns whether every order is a priority order', async () => {
    await receiveOrder({ ...orderReceived('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124'), customer_type: 'B2B', is_priority: true });

    const res = await request(app).get('/orders');

    // The priority order first (US-CT-14 AC2)
    expect(res.body.data).toEqual([
      expect.objectContaining({ order_number: 'G4U-2026-000124', is_priority: true }),
      expect.objectContaining({ order_number: 'G4U-2026-000123', is_priority: false }),
    ]);
  });

  it('US-CT-14 AC2: lists a priority order above a normal order, even when it is promised later', async () => {
    await receiveOrder(priorityOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', '2026-12-10T17:00:00Z'));

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000124', 'G4U-2026-000123']);
  });

  it('US-CT-14 AC3: lists the earliest promised delivery date first, among the priority orders and among the normal orders', async () => {
    await receiveOrder(priorityOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', '2026-12-05T17:00:00Z'));
    await receiveOrder(priorityOrder('9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', 'G4U-2026-000125', '2026-12-03T17:00:00Z'));
    await receiveOrder({ ...orderReceived('4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a', 'G4U-2026-000126'), promised_delivery_date: '2026-11-30T17:00:00Z' });

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000125', 'G4U-2026-000124', 'G4U-2026-000126', 'G4U-2026-000123']);
  });

  it('US-CT-14 AC5: lists a new B2B order among the other priority orders by its promised delivery date', async () => {
    await receiveOrder(priorityOrder('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124', '2026-12-01T17:00:00Z'));
    await receiveOrder(priorityOrder('9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', 'G4U-2026-000125', '2026-12-05T17:00:00Z'));

    // Received last, but promised between the other two
    await receiveOrder(priorityOrder('4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a', 'G4U-2026-000126', '2026-12-03T17:00:00Z'));

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000124', 'G4U-2026-000126', 'G4U-2026-000125', 'G4U-2026-000123']);
  });

  it('US-CT-14 AC4: keeps priority orders first when the overview is filtered on a status', async () => {
    const reservedPriorityOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await receiveOrder(priorityOrder(reservedPriorityOrderId, 'G4U-2026-000124', '2026-12-10T17:00:00Z'));
    // A priority order with another status, which the filter leaves out
    await receiveOrder(priorityOrder('9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', 'G4U-2026-000125', '2026-12-01T17:00:00Z'));
    await handleEvent(envelope('stock.reserved', {}, 'WAREHOUSE', reservedPriorityOrderId));
    await handleEvent(envelope('stock.reserved', {}, 'WAREHOUSE'));

    expect(await listedOrderNumbers('?status=STOCK_RESERVED')).toEqual(['G4U-2026-000124', 'G4U-2026-000123']);
  });
});

/** Tests for US-CT-21: the order detail page gets its order from GET /orders/:orderId. */
describe('GET /orders/:orderId', () => {
  it('US-CT-21 AC1: returns the order with its order number and current status', async () => {
    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_number: 'G4U-2026-000123', current_status: 'ORDER_RECEIVED' });
  });

  it('US-CT-30 AC1: returns the id and SKU of every item, so the page can request a reprint of one', async () => {
    const orderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await receiveOrder({
      ...orderReceived(orderId, 'G4U-2026-000124'),
      items: [{ order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', sku: 'TSH-WHT-M-001', quantity: 3 }],
    });

    const res = await request(app).get(`/orders/${orderId}`);

    expect(res.body.items).toEqual([{ order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', sku: 'TSH-WHT-M-001', quantity: 3 }]);
  });

  it('US-CT-12 AC1: returns the return of the order too', async () => {
    await handleEvent(envelope('return.requested', { return_id: RETURN_ID, order_id: ORDER_ID, reason: 'WRONG_PRINT' }, 'WEBSHOP'));

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.latest_return).toMatchObject({ return_id: RETURN_ID, step: 'REQUESTED' });
  });

  it('US-CT-09 AC3: returns when every open issue was reported by the partner', async () => {
    await handleEvent({
      ...envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'),
      occurred_at: '2026-11-29T09:00:00Z',
    });
    // A later event moves the last update of the order on, so only the time of the issue itself can pass the test
    await handleEvent({ ...envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE'), occurred_at: '2026-11-30T08:00:00Z' });

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.open_exceptions).toEqual([
      expect.objectContaining({ exception_type: 'LOST_PACKAGE', created_at: '2026-11-29T09:00:00.000Z' }),
    ]);
  });

  it('US-CT-10 AC4: returns the responsible partner of every open issue of one order too', async () => {
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.open_exceptions).toEqual([expect.objectContaining({ responsible_partner: 'DHL' })]);
  });

  it('US-CT-09 AC3: always lists two issues reported at the same moment in the same order', async () => {
    // The higher id is saved first, so the order of saving can't pass the test
    const issue = { orderId: ORDER_ID, exceptionType: 'PRINT_FAILED', reason: 'Test', createdAt: new Date(OCCURRED_AT) } as const;
    await prisma.orderException.create({ data: { ...issue, exceptionId: 'b0000000-0000-4000-8000-000000000002' } });
    await prisma.orderException.create({ data: { ...issue, exceptionId: 'a0000000-0000-4000-8000-000000000001' } });

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.open_exceptions.map((exception: { exception_id: string }) => exception.exception_id)).toEqual([
      'a0000000-0000-4000-8000-000000000001',
      'b0000000-0000-4000-8000-000000000002',
    ]);
  });

  it('US-CT-21 AC8: returns the note of the order', async () => {
    await prisma.trackedOrder.update({ where: { orderId: ORDER_ID }, data: { notes: 'Customer called about the colour' } });

    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.notes).toBe('Customer called about the colour');
  });

  it('US-CT-21 AC8: returns null as note until one is saved', async () => {
    const res = await request(app).get(`/orders/${ORDER_ID}`);

    expect(res.body.notes).toBeNull();
  });

  it('answers 404 NOT_FOUND for an unknown order', async () => {
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    const res = await request(app).get(`/orders/${unknownOrderId}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Order ${unknownOrderId} not found.` } });
  });

  it('still answers GET /orders/stream with the live stream, not as an order id', async () => {
    // A HEAD request ends as soon as the headers are in, so the open stream doesn't keep the test waiting
    const res = await request(app).head('/orders/stream');

    expect(res.headers['content-type']).toBe('text/event-stream');
  });
});

/** Tests for US-CT-21 AC8: the employee saves a note on an order with PUT /orders/:orderId/notes. */
describe('PUT /orders/:orderId/notes', () => {
  /** Saves `body` as the note of the order from beforeEach. */
  const saveNotes = (body: unknown) => request(app).put(`/orders/${ORDER_ID}/notes`).send(body as object);

  it('AC8: saves the note, so the order shows it the next time it is opened', async () => {
    const res = await saveNotes({ notes: 'Customer called about the colour' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_number: 'G4U-2026-000123', notes: 'Customer called about the colour' });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.notes).toBe('Customer called about the colour');
  });

  it('AC8: replaces the previous note', async () => {
    await saveNotes({ notes: 'First note' });

    await saveNotes({ notes: 'Second note' });

    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.notes).toBe('Second note');
  });

  it.each(['', '   '])('AC8: clears the note with %j', async (empty) => {
    await saveNotes({ notes: 'First note' });

    const res = await saveNotes({ notes: empty });

    expect(res.body.notes).toBeNull();
  });

  it('AC8: also saves a note on a delivered order', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    const res = await saveNotes({ notes: 'Complaint about the print' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ current_status: 'DELIVERED', notes: 'Complaint about the print' });
  });

  it('keeps the note to the Control Tower: sends nothing to the partners', async () => {
    await saveNotes({ notes: 'Customer called about the colour' });

    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('accepts a note of 2000 characters', async () => {
    const res = await saveNotes({ notes: 'a'.repeat(2000) });

    expect(res.status).toBe(200);
  });

  it.each([
    [{ notes: 'a'.repeat(2001) }, 'notes: Too big: expected string to have <=2000 characters'],
    [{}, 'notes: Invalid input: expected string, received undefined'],
    [{ notes: 42 }, 'notes: Invalid input: expected string, received number'],
  ])('answers 400 VALIDATION_FAILED for %j and saves nothing', async (body, message) => {
    const res = await saveNotes(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message } });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.notes).toBeNull();
  });

  it('answers 404 NOT_FOUND for an unknown order', async () => {
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    const res = await request(app).put(`/orders/${unknownOrderId}/notes`).send({ notes: 'A note' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Order ${unknownOrderId} not found.` } });
  });
});

/** Tests for US-CT-16: the employee changes the priority of an order with PATCH /orders/:orderId. */
describe('PATCH /orders/:orderId', () => {
  it('US-CT-16 AC1: makes a normal order a priority order and returns it', async () => {
    // The order from beforeEach is a B2C order without priority
    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, customer_type: 'B2C', is_priority: true });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.is_priority).toBe(true);
  });

  it('US-CT-16 AC1: sends order.priority_changed to the partners through the outbox', async () => {
    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(await prisma.outboxEvent.findMany()).toEqual([
      expect.objectContaining({
        eventType: 'order.priority_changed',
        correlationId: ORDER_ID,
        payload: { order_id: ORDER_ID, is_priority: true },
        publishedAt: null,
      }),
    ]);
  });

  it('takes the priority away again with is_priority false', async () => {
    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: false });

    expect(res.body.is_priority).toBe(false);
    // Both changes are sent; any order, because both can be saved in the same millisecond
    const payloads = (await prisma.outboxEvent.findMany()).map((event) => event.payload);
    expect(payloads).toHaveLength(2);
    expect(payloads).toEqual(expect.arrayContaining([{ order_id: ORDER_ID, is_priority: false }]));
  });

  it('US-CT-16 AC2: lists an order made priority above the normal orders', async () => {
    // Promised earlier than the order from beforeEach, so only its new priority can move the order from beforeEach above this one
    await receiveOrder({ ...orderReceived('7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12', 'G4U-2026-000124'), promised_delivery_date: '2026-11-30T17:00:00Z' });

    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000123', 'G4U-2026-000124']);
  });

  it('US-CT-16 AC3: lists an order without priority among the normal orders again', async () => {
    const formerPriorityOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    // Promised later than the order from beforeEach, so it stays above it only as long as it is a priority order
    await receiveOrder(priorityOrder(formerPriorityOrderId, 'G4U-2026-000124', '2026-12-10T17:00:00Z'));

    await request(app).patch(`/orders/${formerPriorityOrderId}`).send({ is_priority: false });

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000123', 'G4U-2026-000124']);
  });

  it('sends nothing to the partners when the priority stays the same', async () => {
    // The order from beforeEach is already a normal order
    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: false });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, is_priority: false });
    expect(await prisma.outboxEvent.count()).toBe(0);
    // Nothing changed, so nothing is added to the event history either
    expect(await prisma.orderEvent.count({ where: { eventType: 'order.priority_changed' } })).toBe(0);
  });

  it('US-CT-16 AC4: adds the change to the event history of the order, with its time, reported by the Control Tower', async () => {
    const before = new Date();

    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    const event = await prisma.orderEvent.findFirst({ where: { orderId: ORDER_ID, eventType: 'order.priority_changed' }, include: { partner: true } });
    expect(event).toMatchObject({ category: 'ORDER', payload: { order_id: ORDER_ID, is_priority: true }, partner: { name: 'CONTROL_TOWER' } });
    expect(event?.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(event?.occurredAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('US-CT-16 AC4: the event in the history is the message to the partners: the same id and time', async () => {
    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    const [message] = await prisma.outboxEvent.findMany();
    const event = await prisma.orderEvent.findUnique({ where: { eventId: message.eventId } });
    expect(event?.occurredAt).toEqual(message.createdAt);
  });

  it('US-CT-16 AC4: shows the change in the timeline of the order, with which way it went', async () => {
    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    const res = await request(app).get(`/orders/${ORDER_ID}/events`);

    expect(res.body.data).toContainEqual(
      expect.objectContaining({ event_type: 'order.priority_changed', producer: 'CONTROL_TOWER', payload: { order_id: ORDER_ID, is_priority: true } }),
    );
  });

  it('US-CT-16 AC5: tells every open overview, so another browser updates without a reload', async () => {
    const otherBrowser = fakeConnection();
    subscribe(otherBrowser.res);

    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(otherBrowser.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    otherBrowser.close();
  });

  it('tells no open overview when the priority stays the same', async () => {
    const otherBrowser = fakeConnection();
    subscribe(otherBrowser.res);

    // The order from beforeEach is already a normal order
    await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: false });

    expect(otherBrowser.write).not.toHaveBeenCalledWith('data: orders-changed\n\n');
    otherBrowser.close();
  });

  it('US-CT-16 AC1: answers 409 CONFLICT and sends nothing for a delivered order, because only an open order can change', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: 'Order G4U-2026-000123 is already delivered.' } });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.is_priority).toBe(false);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 400 VALIDATION_FAILED and changes nothing when is_priority is not a boolean', async () => {
    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: 'yes' });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringMatching(/^is_priority: /) });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 404 NOT_FOUND and sends nothing for an unknown order', async () => {
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    const res = await request(app).patch(`/orders/${unknownOrderId}`).send({ is_priority: true });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Order ${unknownOrderId} not found.` } });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

/** Tests for US-CT-25: the employee flags an order with POST and removes the flag with DELETE /orders/:orderId/flag. */
describe('/orders/:orderId/flag', () => {
  const FLAG = { issue: 'Wrong logo on the mugs', responsible_partner: 'PRINTZ' };
  const UNKNOWN_ID = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

  beforeEach(() => {
    sendEmail.mockReset().mockResolvedValue();
  });

  /** Flags the order from beforeEach with `body`. */
  const flag = (body: object = FLAG) => request(app).post(`/orders/${ORDER_ID}/flag`).send(body);
  /** Removes the flag of the order from beforeEach. */
  const unflag = () => request(app).delete(`/orders/${ORDER_ID}/flag`);
  /** The flag events in the history of the order. */
  const flagEvents = () => prisma.orderEvent.findMany({ where: { orderId: ORDER_ID, eventType: { in: ['order.flagged', 'order.unflagged'] } }, include: { partner: true } });

  it('US-CT-25 AC1: flags the order, so the overview shows it as flagged', async () => {
    expect((await request(app).get('/orders')).body.data[0].is_flagged).toBe(false);

    const res = await flag();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, is_flagged: true });
    expect((await request(app).get('/orders')).body.data[0].is_flagged).toBe(true);
  });

  it('US-CT-25 AC1: keeps the issue and the responsible partner in the event history of the order', async () => {
    await flag();

    expect(await flagEvents()).toEqual([
      expect.objectContaining({ eventType: 'order.flagged', category: 'ORDER', payload: { order_id: ORDER_ID, ...FLAG }, partner: expect.objectContaining({ name: 'CONTROL_TOWER' }) }),
    ]);
  });

  it('US-CT-25 AC1: also flags a delivered order', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    const res = await flag();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ current_status: 'DELIVERED', is_flagged: true });
  });

  it('US-CT-25 AC1: keeps a flagged order in the overview after its delivery, until the flag is removed', async () => {
    await flag();
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    expect(await listedOrderNumbers()).toEqual(['G4U-2026-000123']);
    await unflag();
    expect(await listedOrderNumbers()).toEqual([]);
  });

  it('answers 409 CONFLICT for an order that is already flagged, and keeps only the first issue', async () => {
    await flag();

    const res = await flag({ ...FLAG, issue: 'Another issue' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: 'Order G4U-2026-000123 is already flagged.' } });
    expect(await flagEvents()).toHaveLength(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['issue', { ...FLAG, issue: '' }],
    ['issue', { ...FLAG, issue: '   ' }],
    ['issue', { ...FLAG, issue: 'a'.repeat(2001) }],
    ['issue', { responsible_partner: 'PRINTZ' }],
    ['responsible_partner', { ...FLAG, responsible_partner: 'AMAZON' }],
    ['responsible_partner', { issue: FLAG.issue }],
  ])('answers 400 VALIDATION_FAILED about %s and flags nothing (case %#)', async (field, body) => {
    const res = await flag(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringMatching(new RegExp(`^${field}: `)) });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.is_flagged).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('US-CT-25 AC2, AC3, AC4: emails the order number, the issue and the responsible partner', async () => {
    await flag();

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      'supply-chain@gifts4u.local',
      'Flagged order G4U-2026-000123',
      'Order: G4U-2026-000123\nResponsible partner: PRINTZ\n\nIssue:\nWrong logo on the mugs',
    );
  });

  it('US-CT-25 AC2: sends to FLAG_EMAIL_TO when it is set', async () => {
    process.env.FLAG_EMAIL_TO = 'planning@gifts4u.local';
    try {
      await flag();
    } finally {
      delete process.env.FLAG_EMAIL_TO;
    }

    expect(sendEmail).toHaveBeenCalledWith('planning@gifts4u.local', expect.any(String), expect.any(String));
  });

  it('keeps the flag and logs it when the email can not be sent', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:1025'));

    const res = await flag();

    expect(res.status).toBe(200);
    expect(res.body.is_flagged).toBe(true);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('G4U-2026-000123'), expect.any(Error));
    error.mockRestore();
  });

  it('answers without waiting for a slow mail server', async () => {
    let finishSending = () => {};
    sendEmail.mockReturnValueOnce(new Promise((resolve) => (finishSending = resolve)));

    try {
      // With a timeout, so the test fails instead of hanging when the answer does wait for the email
      expect((await flag().timeout(2000)).status).toBe(200);
    } finally {
      finishSending();
    }
  });

  it('US-CT-25 AC5: sends no email when the flag is removed', async () => {
    await flag();
    sendEmail.mockClear();

    await unflag();

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('US-CT-25 AC5: removes the flag, and the history shows it', async () => {
    await flag();

    const res = await unflag();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, is_flagged: false });
    expect((await flagEvents()).map((event) => event.eventType).sort()).toEqual(['order.flagged', 'order.unflagged']);
  });

  it('changes nothing when the flag of an order without one is removed', async () => {
    const res = await unflag();

    expect(res.status).toBe(200);
    expect(res.body.is_flagged).toBe(false);
    expect(await flagEvents()).toEqual([]);
  });

  it('can flag an order again after its flag was removed', async () => {
    await flag();
    await unflag();

    expect((await flag()).body.is_flagged).toBe(true);
  });

  it('keeps the flag to the Control Tower: sends nothing to the partners', async () => {
    await flag();
    await unflag();

    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('tells every open page about a new and a removed flag, so another browser updates without a reload', async () => {
    const otherBrowser = fakeConnection();
    subscribe(otherBrowser.res);
    const updates = () => otherBrowser.write.mock.calls.filter(([text]) => text === 'data: orders-changed\n\n').length;

    await flag();
    expect(updates()).toBe(1);
    await unflag();
    expect(updates()).toBe(2);
    otherBrowser.close();
  });

  it('answers 404 NOT_FOUND for an unknown order', async () => {
    const error = { code: 'NOT_FOUND', message: `Order ${UNKNOWN_ID} not found.` };

    expect((await request(app).post(`/orders/${UNKNOWN_ID}/flag`).send(FLAG)).body).toEqual({ error });
    expect((await request(app).delete(`/orders/${UNKNOWN_ID}/flag`)).body).toEqual({ error });
  });
});

/** Tests for US-CT-32: the employee sends a message about an order to a partner. */
describe('POST /orders/:orderId/messages', () => {
  const MESSAGE = { recipient: 'DHL', body: 'Can you deliver before Friday?' };

  beforeEach(() => {
    sendEmail.mockReset().mockResolvedValue();
  });

  /** Sends `body` as the message about the order from beforeEach. */
  const sendMessage = (body: object = MESSAGE) => request(app).post(`/orders/${ORDER_ID}/messages`).send(body);
  /** The messages in the event history of the order. */
  const messageEvents = () => prisma.orderEvent.findMany({ where: { orderId: ORDER_ID, eventType: 'partner.message.sent' }, include: { partner: true } });

  it('US-CT-32 AC1, AC2: emails the message with the order number to the partner', async () => {
    const res = await sendMessage();

    expect(res.status).toBe(202);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      'dhl@partners.gifts4u.local',
      'Message about order G4U-2026-000123',
      'Order: G4U-2026-000123\n\nCan you deliver before Friday?',
    );
  });

  it.each(['WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT'])('US-CT-32 AC1: sends to the configured contact address of %s', async (recipient) => {
    process.env[`PARTNER_EMAIL_${recipient}`] = 'contact@partner.example';
    try {
      await sendMessage({ ...MESSAGE, recipient });
    } finally {
      delete process.env[`PARTNER_EMAIL_${recipient}`];
    }

    expect(sendEmail).toHaveBeenCalledWith('contact@partner.example', expect.any(String), expect.any(String));
  });

  it('US-CT-32 AC3: adds the message to the event history of the order, with the time and the partner', async () => {
    const before = Date.now();

    await sendMessage();

    const [event, ...others] = await messageEvents();
    expect(others).toEqual([]);
    expect(event).toMatchObject({ category: 'PARTNER', payload: { order_id: ORDER_ID, ...MESSAGE }, partner: { name: 'CONTROL_TOWER' } });
    expect(event.occurredAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('sends partner.message.sent to the message broker, as the same event as in the history', async () => {
    await sendMessage();

    const [event] = await messageEvents();
    expect(await prisma.outboxEvent.findMany()).toEqual([
      expect.objectContaining({
        eventId: event.eventId,
        eventType: 'partner.message.sent',
        correlationId: ORDER_ID,
        payload: { message_id: expect.any(String), order_id: ORDER_ID, ...MESSAGE },
        createdAt: event.occurredAt,
      }),
    ]);
  });

  it('also sends a message about a delivered order', async () => {
    await handleEvent(envelope('shipment.delivered', { leg: 'PRINTZ_TO_CUSTOMER', delivered_at: OCCURRED_AT }, 'DHL'));

    expect((await sendMessage()).status).toBe(202);
  });

  it.each([
    // US-CT-32 AC4: nothing is sent for an empty message
    ['body', { ...MESSAGE, body: '' }],
    ['body', { ...MESSAGE, body: ' \n ' }],
    ['body', { ...MESSAGE, body: 'a'.repeat(2001) }],
    ['body', { recipient: 'DHL' }],
    ['recipient', { ...MESSAGE, recipient: 'CONTROL_TOWER' }],
    ['recipient', { body: MESSAGE.body }],
  ])('answers 400 VALIDATION_FAILED about %s and sends nothing (case %#)', async (field, body) => {
    const res = await sendMessage(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringMatching(new RegExp(`^${field}: `)) });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await messageEvents()).toEqual([]);
  });

  it('answers 500 and saves nothing when the email can not be sent', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:1025'));

    const res = await sendMessage();

    expect(res.status).toBe(500);
    expect(await messageEvents()).toEqual([]);
    expect(await prisma.outboxEvent.count()).toBe(0);
    error.mockRestore();
  });

  it('tells every open page, so its timeline shows the message without a reload', async () => {
    const otherBrowser = fakeConnection();
    subscribe(otherBrowser.res);

    await sendMessage();

    expect(otherBrowser.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    otherBrowser.close();
  });

  it('answers 404 NOT_FOUND for an unknown order and sends no email', async () => {
    const unknownId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    const res = await request(app).post(`/orders/${unknownId}/messages`).send(MESSAGE);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Order ${unknownId} not found.` } });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

/** Tests for US-CT-21: the timeline of the order detail page gets its events from GET /orders/:orderId/events. */
describe('GET /orders/:orderId/events', () => {
  /** Sends an event about the order from beforeEach, at the given time. */
  const sendAt = (eventType: string, producer: 'WAREHOUSE' | 'PRINTZ', occurredAt: string) =>
    handleEvent({ ...envelope(eventType, {}, producer), occurred_at: occurredAt });

  it('AC2: returns all events of the order in time order, oldest first', async () => {
    // Received out of order, as messages can arrive late
    await sendAt('print.started', 'PRINTZ', '2026-11-27T10:00:00Z');
    await sendAt('stock.reserved', 'WAREHOUSE', '2026-11-26T15:00:00Z');
    await sendAt('print.requested', 'WAREHOUSE', '2026-11-26T16:00:00Z');

    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events');

    expect(res.status).toBe(200);
    expect(res.body.data.map((event: { event_type: string }) => event.event_type)).toEqual([
      'stock.reserved',
      'print.requested',
      'print.started',
    ]);
  });

  it('AC2: sorts events of the same time by event id, so every request gives the same order', async () => {
    const sameTime = '2026-11-27T11:00:00Z';
    const later = { ...envelope('print.completed', {}, 'PRINTZ'), event_id: 'ffffffff-0000-4000-8000-000000000000', occurred_at: sameTime };
    const earlier = { ...envelope('transport.requested', {}, 'PRINTZ'), event_id: '00000000-0000-4000-8000-000000000000', occurred_at: sameTime };
    await handleEvent(later);
    await handleEvent(earlier);

    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events');

    expect(res.body.data.map((event: { event_id: string }) => event.event_id)).toEqual([earlier.event_id, later.event_id]);
  });

  it('AC2: leaves out the events of other orders', async () => {
    const otherOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await receiveOrder(orderReceived(otherOrderId, 'G4U-2026-000124'));
    await handleEvent(envelope('stock.reserved', {}, 'WAREHOUSE', otherOrderId));

    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events');

    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it('AC3: returns the time every event happened at the partner', async () => {
    await sendAt('print.started', 'PRINTZ', '2026-11-27T10:00:00Z');

    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events');

    // An ISO 8601 string with milliseconds, as toISOString() writes it
    expect(res.body.data).toEqual([expect.objectContaining({ event_type: 'print.started', occurred_at: '2026-11-27T10:00:00.000Z' })]);
  });

  it('AC4: returns the partner that reported every event as producer', async () => {
    await sendAt('stock.reserved', 'WAREHOUSE', '2026-11-26T15:00:00Z');
    await sendAt('print.started', 'PRINTZ', '2026-11-27T10:00:00Z');

    const res = await request(app).get('/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events');

    expect(res.body.data.map((event: { producer: string }) => event.producer)).toEqual(['WAREHOUSE', 'PRINTZ']);
  });

  it('answers 404 NOT_FOUND for an unknown order', async () => {
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    const res = await request(app).get(`/orders/${unknownOrderId}/events`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Order ${unknownOrderId} not found.` } });
  });
});

/** Tests for US-CT-19 AC3: an order that waits for stock shows when the restock is expected. */
describe('expected restock date', () => {
  const SKU = 'MUG-WHT-330ML-001';

  /** The Warehouse orders a restock of the SKU, and Hong Kong Novelty Goods confirms it with the expected date if given. */
  const orderRestock = async (sku: string, expectedDeliveryDate?: string) => {
    const restockOrderId = randomUUID();
    await handleEvent(
      envelope('restock.ordered', { restock_order_id: restockOrderId, sku, quantity_ordered: 500, trigger_type: 'AUTOMATIC' }, 'WAREHOUSE', restockOrderId),
    );
    if (expectedDeliveryDate) {
      await handleEvent(
        envelope('restock.confirmed', { restock_order_id: restockOrderId, sku, quantity_ordered: 500, expected_delivery_date: expectedDeliveryDate }, 'HK_EXPORT', restockOrderId),
      );
    }
    return restockOrderId;
  };

  /** The Warehouse reports that the SKU is short for the order from beforeEach. */
  const reportOutOfStock = (sku = SKU) =>
    handleEvent(
      envelope('stock.out_of_stock', { order_id: ORDER_ID, sku, quantity_requested: 1, quantity_available: 0, ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') }, 'WAREHOUSE'),
    );

  /** The expected restock date of the first issue of the order from beforeEach, as its detail page gets it. */
  const expectedRestockDate = async () => (await request(app).get(`/orders/${ORDER_ID}`)).body.open_exceptions[0].expected_restock_date;

  beforeEach(async () => {
    await prisma.restockOrder.deleteMany();
  });

  it('AC3: returns the expected date of the open restock order for the SKU that is short', async () => {
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await reportOutOfStock();

    expect(await expectedRestockDate()).toBe('2026-12-14T12:00:00.000Z');
  });

  it('AC3: returns the earliest date when several restock orders for the SKU are open', async () => {
    await orderRestock(SKU, '2026-12-20T12:00:00Z');
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await orderRestock(SKU, '2026-12-17T12:00:00Z');
    await reportOutOfStock();

    expect(await expectedRestockDate()).toBe('2026-12-14T12:00:00.000Z');
  });

  it('AC3: returns null while the restock order is not confirmed, so it has no expected date', async () => {
    await orderRestock(SKU);
    await reportOutOfStock();

    expect(await expectedRestockDate()).toBeNull();
  });

  it('AC3: returns null when the restock order is already delivered', async () => {
    const restockOrderId = await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await prisma.restockOrder.update({ where: { restockOrderId }, data: { status: 'DELIVERED' } });
    await reportOutOfStock();

    expect(await expectedRestockDate()).toBeNull();
  });

  it('AC3: returns null once the stock is reserved, even while the issue is still open', async () => {
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await reportOutOfStock();
    await handleEvent(envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE'));

    expect(await expectedRestockDate()).toBeNull();
  });

  it('AC3: returns null when only another SKU is restocked', async () => {
    await orderRestock('TSH-WHT-M-001', '2026-12-14T12:00:00Z');
    await reportOutOfStock();

    expect(await expectedRestockDate()).toBeNull();
  });

  it('AC3: returns null for an issue that is not out of stock', async () => {
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));

    expect(await expectedRestockDate()).toBeNull();
  });

  it('AC3: returns the date in the overview too, as both get the same TrackedOrder', async () => {
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await reportOutOfStock();

    const res = await request(app).get('/orders');

    expect(res.body.data[0].open_exceptions[0].expected_restock_date).toBe('2026-12-14T12:00:00.000Z');
  });

  it('AC3: returns the date after a priority change too, so the detail page keeps showing it', async () => {
    await orderRestock(SKU, '2026-12-14T12:00:00Z');
    await reportOutOfStock();

    const res = await request(app).patch(`/orders/${ORDER_ID}`).send({ is_priority: true });

    expect(res.body.open_exceptions[0].expected_restock_date).toBe('2026-12-14T12:00:00.000Z');
  });
});
