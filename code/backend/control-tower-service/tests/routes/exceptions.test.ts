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
import { fakeConnection } from '../helpers/connection.js';
import { subscribe } from '../../src/lib/live.js';

createTestDatabase('test-exceptions-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');
const { exceptionService } = await import('../../src/services/index.js');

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
          assigned_to: null,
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

  it('US-CT-31 AC5: filters on more than one follow-up status, such as every issue that is not resolved', async () => {
    await lostPackage();
    await breakdown();
    await prisma.orderException.updateMany({ where: { exceptionType: 'LOST_PACKAGE' }, data: { followUpStatus: 'IN_PROGRESS' } });

    expect(await listedTypes('?follow_up_status=OPEN,IN_PROGRESS')).toEqual(['LOST_PACKAGE', 'MACHINE_BREAKDOWN']);
    expect(await listedTypes('?follow_up_status=OPEN,RESOLVED')).toEqual(['MACHINE_BREAKDOWN']);
  });

  it('US-CT-31 AC5: without a filter it also lists resolved issues and those of delivered orders', async () => {
    await lostPackage();
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED' } });
    await prisma.trackedOrder.updateMany({ data: { currentStatus: 'DELIVERED' } });

    expect(await listedTypes()).toEqual(['LOST_PACKAGE']);
  });

  it('with open_orders=true it leaves out a delivered order, unless the order is flagged, like the overview', async () => {
    await lostPackage();
    expect(await listedTypes('?open_orders=true')).toEqual(['LOST_PACKAGE']);

    await prisma.trackedOrder.updateMany({ data: { currentStatus: 'DELIVERED' } });
    expect(await listedTypes('?open_orders=true')).toEqual([]);
    expect(await listedTypes('?open_orders=false')).toEqual(['LOST_PACKAGE']);

    await prisma.trackedOrder.updateMany({ data: { isFlagged: true } });
    expect(await listedTypes('?open_orders=true')).toEqual(['LOST_PACKAGE']);
  });

  it('answers 400 VALIDATION_FAILED when open_orders is not true or false', async () => {
    const res = await request(app).get('/exceptions?open_orders=yes');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'open_orders must be true or false.' } });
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

  it.each(['DONE', 'OPEN,DONE', ''])('answers 400 VALIDATION_FAILED for the unknown follow-up status "%s"', async (status) => {
    const res = await request(app).get(`/exceptions?follow_up_status=${status}`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'follow_up_status must be one or more of OPEN, IN_PROGRESS, RESOLVED.' },
    });
  });
});

/** Tests for assigning an issue and changing its follow-up status. */
describe('PATCH /exceptions/:exceptionId', () => {
  /** The only issue, as saved in the database. */
  const savedIssue = () => prisma.orderException.findFirstOrThrow();

  /** Sends `body` for the only issue. */
  const patchIssue = async (body: object) => request(app).patch(`/exceptions/${(await savedIssue()).exceptionId}`).send(body);

  beforeEach(() => lostPackage());

  it('US-CT-31 AC1: saves the assignee and returns it with the issue', async () => {
    const res = await patchIssue({ assigned_to: ' Fiona ' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_number: 'G4U-2026-000123', assigned_to: 'Fiona', follow_up_status: 'OPEN' });
    expect((await request(app).get('/exceptions')).body.data[0].assigned_to).toBe('Fiona');
  });

  it.each([null, '', '  '])('removes the assignee for %j', async (assigned_to) => {
    await patchIssue({ assigned_to: 'Fiona' });

    expect((await patchIssue({ assigned_to })).body.assigned_to).toBeNull();
  });

  it('US-CT-31 AC3: saves In progress and keeps the assignee; the issue stays open on the order', async () => {
    await patchIssue({ assigned_to: 'Fiona' });

    const res = await patchIssue({ follow_up_status: 'IN_PROGRESS' });

    expect(res.body).toMatchObject({ assigned_to: 'Fiona', follow_up_status: 'IN_PROGRESS' });
    expect((await request(app).get(`/orders/${ORDER_ID}`)).body.open_exceptions).toHaveLength(1);
  });

  it('US-CT-31 AC4: a resolved issue is no longer an open issue of the order in the overview', async () => {
    await patchIssue({ follow_up_status: 'RESOLVED' });

    expect((await request(app).get('/orders')).body.data[0].open_exceptions).toEqual([]);
    expect((await savedIssue()).resolvedAt).toBeInstanceOf(Date);
  });

  it('opens a resolved issue again', async () => {
    await patchIssue({ follow_up_status: 'RESOLVED' });

    await patchIssue({ follow_up_status: 'OPEN' });

    expect((await request(app).get('/orders')).body.data[0].open_exceptions).toHaveLength(1);
    expect((await savedIssue()).resolvedAt).toBeNull();
  });

  it('keeps the time an issue was resolved when it is assigned later', async () => {
    const resolvedAt = new Date('2026-12-18T12:00:00Z');
    await prisma.orderException.updateMany({ data: { followUpStatus: 'RESOLVED', resolvedAt } });

    await patchIssue({ assigned_to: 'Fiona' });

    expect((await savedIssue()).resolvedAt).toEqual(resolvedAt);
  });

  it('keeps both changes when one employee resolves an issue while another assigns it', async () => {
    const { exceptionId } = await savedIssue();

    // Straight to the service: two requests never overlap in a test
    await Promise.all([
      exceptionService.updateException(exceptionId, { follow_up_status: 'RESOLVED' }),
      exceptionService.updateException(exceptionId, { assigned_to: 'Fiona' }),
    ]);

    expect(await savedIssue()).toMatchObject({ followUpStatus: 'RESOLVED', assignedTo: 'Fiona', resolvedAt: expect.any(Date) });
  });

  it('tells every open page that something changed', async () => {
    const overview = fakeConnection();
    subscribe(overview.res);

    await patchIssue({ assigned_to: 'Fiona' });

    expect(overview.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    overview.close();
  });

  it.each([{ follow_up_status: 'DONE' }, { assigned_to: 'x'.repeat(101) }, { assigned_to: 5 }, { asigned_to: 'Fiona' }])(
    'answers 400 VALIDATION_FAILED for %j and changes nothing',
    async (body) => {
      const res = await patchIssue(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(await savedIssue()).toMatchObject({ assignedTo: null, followUpStatus: 'OPEN' });
    },
  );

  it('answers 404 NOT_FOUND for an unknown issue', async () => {
    const res = await request(app).patch('/exceptions/unknown').send({ assigned_to: 'Fiona' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Exception unknown not found.' } });
  });
});
