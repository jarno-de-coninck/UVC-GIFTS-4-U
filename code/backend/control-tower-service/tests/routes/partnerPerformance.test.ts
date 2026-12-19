/**
 * Integration tests for the /partner-performance route: problem events in, delays and errors per company out (US-CT-36).
 *
 * Runs against a real SQLite database in `data/test-partner-performance-api.sqlite`.
 *
 * @module tests/routes/partnerPerformance
 */
import { randomUUID } from 'node:crypto';
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived } from '../helpers/events.js';
import type { EventEnvelope } from '../../src/events.js';

/** Fake mailer: the test order is a B2B order, so its issues are emailed. */
jest.unstable_mockModule('../../src/lib/mailer.js', () => ({ sendEmail: jest.fn() }));

createTestDatabase('test-partner-performance-api');

// Imported after the fake mailer and the test database, because they are used when these modules load
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** A day in the middle of the period the tests ask for. */
const IN_PERIOD = '2026-12-02T10:00:00Z';

/** Reports a problem on the test order at `at`: a delay for a `*.delayed` event, an error for any other. */
const report = (eventType: string, producer: EventEnvelope['producer'], at = IN_PERIOD) =>
  handleEvent({ ...envelope(eventType, { leg: 'PRINTZ_TO_CUSTOMER', ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, producer), occurred_at: at });

/** Orders a restock and reports a problem on it, which belongs to no customer order. */
const reportOnRestock = async (eventType: string, producer: EventEnvelope['producer']) => {
  const restock = { restock_order_id: randomUUID(), sku: 'MUG-WHT-330ML-001', quantity_ordered: 100 };
  await handleEvent(envelope('restock.ordered', restock, 'WAREHOUSE', restock.restock_order_id));
  // Hong Kong names the SKU of the restock, DHL only has the id of what it transports (ShipmentBase)
  const about = producer === 'DHL' ? { leg: 'SUPPLIER_TO_WAREHOUSE', reference_id: restock.restock_order_id } : restock;
  const problem = { ...about, ...exceptionInfo('DISPATCH_DELAY', 'TIME', '2026-12-20T10:00:00Z') };
  await handleEvent({ ...envelope(eventType, problem, producer, restock.restock_order_id), occurred_at: IN_PERIOD });
};

/** The delays and errors of every company from 30 November to 13 December, as `{ DHL: [delays, errors] }`. */
const performance = async () => {
  const res = await request(app).get('/partner-performance?from=2026-11-30&to=2026-12-13');
  return Object.fromEntries(
    res.body.data.map(({ partner, delays, errors }: { partner: string; delays: number; errors: number }) => [partner, [delays, errors]]),
  );
};

beforeEach(async () => {
  await clearOrders(prisma);
  await prisma.restockOrder.deleteMany();
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /partner-performance', () => {
  it('US-CT-36 AC2, AC3: shows the delays and errors of all four companies, also when there are none', async () => {
    await report('shipment.delayed', 'DHL');

    const res = await request(app).get('/partner-performance?from=2026-11-30&to=2026-12-13');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        { partner: 'WAREHOUSE', delays: 0, errors: 0 },
        { partner: 'PRINTZ', delays: 0, errors: 0 },
        { partner: 'DHL', delays: 1, errors: 0 },
        { partner: 'HK_EXPORT', delays: 0, errors: 0 },
      ],
    });
  });

  it('US-CT-36 AC3: counts every issue that is not a delay as an error', async () => {
    await report('stock.out_of_stock', 'WAREHOUSE');
    await report('print.delayed', 'PRINTZ');
    await report('print.failed', 'PRINTZ');
    await report('print.failed', 'PRINTZ');
    await report('shipment.failed', 'DHL');

    expect(await performance()).toEqual({ WAREHOUSE: [0, 1], PRINTZ: [1, 2], DHL: [0, 1], HK_EXPORT: [0, 0] });
  });

  it('US-CT-36 AC2: counts the delays of a restock too, for the company that reported them', async () => {
    await reportOnRestock('restock.delayed', 'HK_EXPORT');
    await reportOnRestock('shipment.delayed', 'DHL');

    expect(await performance()).toMatchObject({ DHL: [1, 0], HK_EXPORT: [1, 0] });
  });

  it('US-CT-36 AC1: counts only the days of the period, in Amsterdam time', async () => {
    // Sunday 29 November 23:59 in Amsterdam: before the period
    await report('print.delayed', 'PRINTZ', '2026-11-29T22:59:00Z');
    // Monday 30 November 00:30 in Amsterdam, though still Sunday in UTC: the first day of the period
    await report('print.delayed', 'PRINTZ', '2026-11-29T23:30:00Z');
    // Sunday 13 December 23:30 in Amsterdam: the last day of the period
    await report('print.failed', 'PRINTZ', '2026-12-13T22:30:00Z');
    // Monday 14 December 00:30 in Amsterdam, though still Sunday in UTC: after the period
    await report('print.failed', 'PRINTZ', '2026-12-13T23:30:00Z');

    expect((await performance()).PRINTZ).toEqual([1, 1]);
  });

  it('does not count events that report no problem', async () => {
    await handleEvent({ ...envelope('print.started', {}, 'PRINTZ'), occurred_at: IN_PERIOD });

    expect((await performance()).PRINTZ).toEqual([0, 0]);
  });

  it('keeps counting an issue after it is resolved: it still happened', async () => {
    await report('shipment.failed', 'DHL');
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED' } });

    expect((await performance()).DHL).toEqual([0, 1]);
  });

  it('answers 400 VALIDATION_FAILED for an invalid date', async () => {
    const res = await request(app).get('/partner-performance?to=2026-02-31');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'to must be a date as YYYY-MM-DD.' } });
  });
});

/** Tests for US-CT-36 AC4: the delays and errors behind the numbers of one company. */
describe('GET /partner-performance/:partner/problems', () => {
  /** The delays and errors of `partner` from 30 November to 13 December. */
  const problemsOf = async (partner: string) =>
    (await request(app).get(`/partner-performance/${partner}/problems?from=2026-11-30&to=2026-12-13`)).body.data;

  it('AC4: lists the delays and errors of the company with their order, newest first', async () => {
    await report('print.delayed', 'PRINTZ', '2026-12-01T10:00:00Z');
    await report('print.failed', 'PRINTZ', '2026-12-02T10:00:00Z');
    await report('shipment.failed', 'DHL');

    const order = { order_id: orderReceived.order_id, order_number: 'G4U-2026-000123' };
    const problem = { event_id: expect.any(String), exception_type: 'MACHINE_BREAKDOWN', reason: 'Test: MACHINE_BREAKDOWN', ...order, sku: null };
    expect(await problemsOf('PRINTZ')).toEqual([
      { ...problem, kind: 'ERROR', occurred_at: '2026-12-02T10:00:00.000Z' },
      { ...problem, kind: 'DELAY', occurred_at: '2026-12-01T10:00:00.000Z' },
    ]);
  });

  it('AC4: lists only the problems in the period', async () => {
    await report('print.delayed', 'PRINTZ', '2026-12-14T10:00:00Z');

    expect(await problemsOf('PRINTZ')).toEqual([]);
  });

  it.each<[string, EventEnvelope['producer']]>([
    ['restock.delayed', 'HK_EXPORT'],
    ['shipment.delayed', 'DHL'],
  ])('AC4: shows the SKU of a restock for %s of %s, which has no order', async (eventType, producer) => {
    await reportOnRestock(eventType, producer);

    expect(await problemsOf(producer)).toEqual([expect.objectContaining({ kind: 'DELAY', order_id: null, order_number: null, sku: 'MUG-WHT-330ML-001' })]);
  });

  it.each([[''], [5], [null]])('still lists a delay of a restock whose SKU is %j, without that SKU', async (sku) => {
    const restockId = randomUUID();
    const delay = { restock_order_id: restockId, sku, ...exceptionInfo('DISPATCH_DELAY', 'TIME', '2026-12-20T10:00:00Z') };
    await handleEvent({ ...envelope('restock.delayed', delay, 'HK_EXPORT', restockId), occurred_at: IN_PERIOD });

    expect(await problemsOf('HK_EXPORT')).toEqual([expect.objectContaining({ exception_type: 'DISPATCH_DELAY', sku: null })]);
  });

  it('AC4: shows the SKU that is short for an out of stock', async () => {
    const shortage = { sku: 'TSH-WHT-M-001', ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') };
    await handleEvent({ ...envelope('stock.out_of_stock', shortage, 'WAREHOUSE'), occurred_at: IN_PERIOD });

    expect(await problemsOf('WAREHOUSE')).toEqual([expect.objectContaining({ order_number: 'G4U-2026-000123', sku: 'TSH-WHT-M-001' })]);
  });

  it.each(['AMAZON', 'WEBSHOP'])('answers 404 NOT_FOUND for %s, which is not one of the four companies', async (partner) => {
    const res = await request(app).get(`/partner-performance/${partner}/problems`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Company ${partner} not found.` } });
  });

  it('answers 400 VALIDATION_FAILED for an invalid date', async () => {
    expect((await request(app).get('/partner-performance/DHL/problems?to=2026-02-31')).status).toBe(400);
  });
});
