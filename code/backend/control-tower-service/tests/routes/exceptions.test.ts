/**
 * Integration tests for the /exceptions routes: issue events in, API response out (US-CT-31).
 *
 * Runs against a real SQLite database in `data/test-exceptions-api.sqlite`.
 *
 * @module tests/routes/exceptions
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from '../helpers/events.js';

createTestDatabase('test-exceptions-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** DHL reports a lost package on the test order at `occurred_at`. */
const lostPackage = (occurred_at = '2026-12-18T10:00:00Z') =>
  handleEvent({ ...envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'), occurred_at });

/** PRINTZ reports a machine breakdown on the test order at `occurred_at`. */
const breakdown = (occurred_at = '2026-12-18T09:00:00Z') =>
  handleEvent({ ...envelope('print.delayed', { order_id: ORDER_ID, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ'), occurred_at });

/** The issue types on a page of GET /exceptions, with an optional query like `?follow_up_status=OPEN`. */
const listedTypes = async (query = ''): Promise<string[]> => {
  const res = await request(app).get(`/exceptions${query}`);
  return res.body.data.map((exception: { exception_type: string }) => exception.exception_type);
};

beforeEach(async () => {
  await clearOrders(prisma);
  // A B2C order, so its issues send no B2B email
  await handleEvent(envelope('order.received', { ...orderReceived, customer_type: 'B2C', is_priority: false }));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for the list of issues. */
describe('GET /exceptions', () => {
  it('US-CT-31 AC2, AC5: lists an issue with its order number; a new one is Open', async () => {
    await lostPackage();

    const res = await request(app).get('/exceptions');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          exception_id: expect.any(String),
          order_id: ORDER_ID,
          order_number: 'G4U-2026-000123',
          exception_type: 'LOST_PACKAGE',
          reason: 'Test: LOST_PACKAGE',
          follow_up_status: 'OPEN',
          responsible_partner: 'DHL',
          revised_delivery_date: null,
          sku: null,
          expected_restock_date: null,
          created_at: '2026-12-18T10:00:00.000Z',
        },
      ],
      page: 1,
      page_size: 25,
      total: 1,
    });
  });

  it('US-CT-31 AC5: filters on follow-up status, and the total counts only those', async () => {
    await lostPackage();
    await breakdown();
    await prisma.orderException.updateMany({ where: { exceptionType: 'LOST_PACKAGE' }, data: { followUpStatus: 'IN_PROGRESS' } });

    const res = await request(app).get('/exceptions?follow_up_status=IN_PROGRESS');

    expect(res.body).toMatchObject({ data: [{ exception_type: 'LOST_PACKAGE' }], total: 1 });
    expect(await listedTypes('?follow_up_status=OPEN')).toEqual(['MACHINE_BREAKDOWN']);
    expect(await listedTypes('?follow_up_status=RESOLVED')).toEqual([]);
  });

  it('US-CT-31 AC5: without a filter it also lists resolved issues and those of delivered orders', async () => {
    await lostPackage();
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED' } });
    await prisma.trackedOrder.updateMany({ data: { currentStatus: 'DELIVERED' } });

    expect(await listedTypes()).toEqual(['LOST_PACKAGE']);
  });

  it('lists the newest issue first, also when an older one arrives later', async () => {
    await lostPackage('2026-12-18T10:00:00Z');
    await breakdown('2026-12-18T09:00:00Z');

    expect(await listedTypes()).toEqual(['LOST_PACKAGE', 'MACHINE_BREAKDOWN']);
  });

  it('returns the page that is asked for, with the total of the whole list', async () => {
    await lostPackage();
    await breakdown();

    const res = await request(app).get('/exceptions?page=2&page_size=1');

    expect(res.body).toMatchObject({ data: [{ exception_type: 'MACHINE_BREAKDOWN' }], page: 2, page_size: 1, total: 2 });
  });

  it('answers 400 VALIDATION_FAILED for an unknown follow-up status', async () => {
    const res = await request(app).get('/exceptions?follow_up_status=DONE');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'follow_up_status must be one of OPEN, IN_PROGRESS, RESOLVED.' },
    });
  });
});
