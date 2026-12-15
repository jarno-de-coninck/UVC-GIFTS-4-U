/**
 * Integration tests for the /kpis route: order and shipment events in, KPIs out (US-CT-35).
 *
 * Runs against a real SQLite database in `data/test-kpis-api.sqlite`.
 *
 * @module tests/routes/kpis
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived } from '../helpers/events.js';

createTestDatabase('test-kpis-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** Every test order is promised on Wednesday 2 December, 17:00 UTC (orderReceived). */
const ON_TIME = '2026-12-01T10:00:00Z';
const LATE = '2026-12-04T10:00:00Z';

/** Sends an order.received for a new order with one mug, and returns its id. */
const receiveOrder = async () => {
  const orderId = randomUUID();
  const order = {
    ...orderReceived,
    order_id: orderId,
    order_number: `G4U-${orderId.slice(0, 8)}`,
    // Its own item id: the ids of the items are unique over all orders
    items: [{ order_item_id: randomUUID(), sku: 'MUG-WHT-330ML-001', quantity: 1 }],
  };
  await handleEvent(envelope('order.received', order, 'WEBSHOP', orderId));
  return orderId;
};

/** Sends a DHL shipment.delivered about the order at `at`, as products/api-message-design.md describes it. */
const deliver = (orderId: string, at: string, leg = 'PRINTZ_TO_CUSTOMER') =>
  handleEvent({
    ...envelope(
      'shipment.delivered',
      {
        shipment_id: randomUUID(),
        tracking_number: `JD-${randomUUID().slice(0, 8)}`,
        request_id: randomUUID(),
        leg,
        reference_type: 'ORDER',
        reference_id: orderId,
        is_redelivery: false,
        delivered_at: at,
      },
      'DHL',
      orderId,
    ),
    occurred_at: at,
  });

/** Receives a new order and delivers it to the customer at `at`. */
const deliverNewOrder = async (at: string) => deliver(await receiveOrder(), at);

/** The on-time KPI of a period, from 30 November to 13 December unless given. */
const onTimeKpi = async (from = '2026-11-30', to = '2026-12-13') => {
  const res = await request(app).get(`/kpis?from=${from}&to=${to}`);
  return res.body.data.find((kpi: { name: string }) => kpi.name === 'ON_TIME_PERCENTAGE');
};

/** The average lead time KPI from 30 November to 13 December. Every test order is received on 26 November, 14:03 UTC. */
const leadTimeKpi = async () => {
  const res = await request(app).get('/kpis?from=2026-11-30&to=2026-12-13');
  return res.body.data.find((kpi: { name: string }) => kpi.name === 'AVERAGE_LEAD_TIME_DAYS');
};

/** Sends a DHL shipment.failed about the order: one new issue on it. */
const reportIssue = (orderId: string) =>
  handleEvent(envelope('shipment.failed', { order_id: orderId, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL', orderId));

/** The open exceptions KPI, of the default period unless a query is given. */
const openExceptionsKpi = async (query = '') => {
  const res = await request(app).get(`/kpis${query}`);
  return res.body.data.find((kpi: { name: string }) => kpi.name === 'OPEN_EXCEPTIONS');
};

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-35: AC1 the percentage of orders delivered on time, AC2 the number of open issues, AC3 the average lead time. */
describe('GET /kpis', () => {
  it('AC1: shows the percentage of delivered orders that arrived on or before their promised delivery date', async () => {
    await deliverNewOrder(ON_TIME);
    // Exactly at the promised moment still counts as on time
    await deliverNewOrder('2026-12-02T17:00:00Z');
    await deliverNewOrder(LATE);

    const res = await request(app).get('/kpis?from=2026-11-30&to=2026-12-13');

    expect(res.status).toBe(200);
    expect(res.body.data).toContainEqual({ name: 'ON_TIME_PERCENTAGE', value: 66.7, status: 'CRITICAL' });
  });

  it('AC1: shows no value and no status when no order was delivered in the period', async () => {
    await receiveOrder();

    expect(await onTimeKpi()).toEqual({ name: 'ON_TIME_PERCENTAGE', value: null, status: null });
  });

  it('AC1: does not count the blanks delivered to PRINTZ, only the parcel to the customer', async () => {
    const orderId = await receiveOrder();
    await deliver(orderId, '2026-11-30T10:00:00Z', 'WAREHOUSE_TO_PRINTZ');

    expect((await onTimeKpi()).value).toBeNull();
  });

  it('AC1: counts a re-delivered order once, by its first delivery', async () => {
    const orderId = await receiveOrder();
    await deliver(orderId, ON_TIME);
    await deliver(orderId, LATE);

    expect((await onTimeKpi()).value).toBe(100);
  });

  it('AC1: does not count an order first delivered before the period, though it was delivered again in it', async () => {
    const orderId = await receiveOrder();
    await deliver(orderId, '2026-11-27T10:00:00Z');
    await deliver(orderId, LATE);

    expect((await onTimeKpi()).value).toBeNull();
  });

  it('AC1: counts the deliveries by their day in Amsterdam', async () => {
    // Sunday 29 November 23:59 in Amsterdam: before the period
    await deliverNewOrder('2026-11-29T22:59:00Z');
    // Monday 30 November 00:30 in Amsterdam, though still Sunday in UTC: the first day of the period, on time
    await deliverNewOrder('2026-11-29T23:30:00Z');
    // Sunday 13 December 23:30 in Amsterdam: the last day of the period, late
    await deliverNewOrder('2026-12-13T22:30:00Z');
    // Monday 14 December 00:30 in Amsterdam, though still Sunday in UTC: after the period
    await deliverNewOrder('2026-12-13T23:30:00Z');

    // Only the two in the period count: one on time, one late
    expect((await onTimeKpi('2026-11-30', '2026-12-13')).value).toBe(50);
  });

  it.each([
    [19, 95, 'OK'],
    [18, 90, 'WARNING'],
    [17, 85, 'WARNING'],
    [16, 80, 'CRITICAL'],
  ])('AC1: %i of 20 orders on time is %i%%, status %s (green from 95%%, orange from 85%%)', async (onTime, percentage, status) => {
    for (let order = 0; order < 20; order++) await deliverNewOrder(order < onTime ? ON_TIME : LATE);

    expect(await onTimeKpi()).toEqual({ name: 'ON_TIME_PERCENTAGE', value: percentage, status });
  });

  it('AC2: shows the number of issues that are not resolved', async () => {
    const orderId = await receiveOrder();
    await reportIssue(orderId);
    await reportIssue(orderId);
    await reportIssue(await receiveOrder());

    expect(await openExceptionsKpi()).toEqual({ name: 'OPEN_EXCEPTIONS', value: 3, status: 'OK' });
  });

  it('AC2: shows 0 without issues', async () => {
    await receiveOrder();

    expect(await openExceptionsKpi()).toEqual({ name: 'OPEN_EXCEPTIONS', value: 0, status: 'OK' });
  });

  it('AC2: does not count resolved issues', async () => {
    await reportIssue(await receiveOrder());
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED' } });

    expect((await openExceptionsKpi()).value).toBe(0);
  });

  it('AC2: does not count the issues of a delivered order, as the overview does not show it', async () => {
    const orderId = await receiveOrder();
    await reportIssue(orderId);
    await deliver(orderId, ON_TIME);

    expect((await openExceptionsKpi()).value).toBe(0);
  });

  it('AC2: counts the issues of a delivered order again while its return has no outcome', async () => {
    const orderId = await receiveOrder();
    await reportIssue(orderId);
    await deliver(orderId, ON_TIME);
    await handleEvent(envelope('return.requested', { return_id: randomUUID(), order_id: orderId, reason: 'DAMAGED' }, 'WEBSHOP', orderId));

    expect((await openExceptionsKpi()).value).toBe(1);
  });

  it('AC2: counts the issues open now, whatever the period', async () => {
    await reportIssue(await receiveOrder());

    expect((await openExceptionsKpi('?from=2020-01-06&to=2020-01-12')).value).toBe(1);
  });

  it.each([
    [4, 'OK'],
    [5, 'WARNING'],
    [9, 'WARNING'],
    [10, 'CRITICAL'],
  ])('AC2: %i open issues is status %s (green up to 4, orange up to 9)', async (issues, status) => {
    const orderId = await receiveOrder();
    for (let issue = 0; issue < issues; issue++) await reportIssue(orderId);

    expect(await openExceptionsKpi()).toEqual({ name: 'OPEN_EXCEPTIONS', value: issues, status });
  });

  it('AC3: shows the average days from receiving the order to delivering it', async () => {
    // 5 and 9 days after 26 November, 14:03
    await deliverNewOrder('2026-12-01T14:03:00Z');
    await deliverNewOrder('2026-12-05T14:03:00Z');

    expect(await leadTimeKpi()).toEqual({ name: 'AVERAGE_LEAD_TIME_DAYS', value: 7, status: 'WARNING' });
  });

  it('AC3: rounds the average to one decimal', async () => {
    // 6 days, and 6 days and 4 hours: 6.08 on average
    await deliverNewOrder('2026-12-02T14:03:00Z');
    await deliverNewOrder('2026-12-02T18:03:00Z');

    expect((await leadTimeKpi()).value).toBe(6.1);
  });

  it('AC3: counts a re-delivered order by its first delivery', async () => {
    const orderId = await receiveOrder();
    await deliver(orderId, '2026-12-01T14:03:00Z');
    await deliver(orderId, '2026-12-05T14:03:00Z');

    expect((await leadTimeKpi()).value).toBe(5);
  });

  it('AC3: shows no value and no status when no order was delivered in the period', async () => {
    await receiveOrder();

    expect(await leadTimeKpi()).toEqual({ name: 'AVERAGE_LEAD_TIME_DAYS', value: null, status: null });
  });

  it.each([
    ['2026-12-02T14:03:00Z', 6, 'OK'],
    ['2026-12-03T18:51:00Z', 7.2, 'WARNING'],
    ['2026-12-03T21:15:00Z', 7.3, 'CRITICAL'],
  ])('AC3: delivered at %s is %s days, status %s (green up to the promised 6 days, orange up to 120%%)', async (at, days, status) => {
    await deliverNewOrder(at);

    expect(await leadTimeKpi()).toEqual({ name: 'AVERAGE_LEAD_TIME_DAYS', value: days, status });
  });

  it('answers 400 VALIDATION_FAILED for an invalid date', async () => {
    const res = await request(app).get('/kpis?to=2026-02-31');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'to must be a date as YYYY-MM-DD.' } });
  });
});
