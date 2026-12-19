/**
 * Integration tests for the /notifications routes: issue events in, API response out (US-CT-27).
 *
 * Runs against a real SQLite database in `data/test-notifications-api.sqlite`.
 *
 * @module tests/routes/notifications
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from '../helpers/events.js';
import { fakeConnection } from '../helpers/connection.js';
import { subscribe } from '../../src/lib/live.js';

createTestDatabase('test-notifications-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** DHL reports a lost package on the test order. */
const lostPackage = () => handleEvent(envelope('shipment.failed', { order_id: ORDER_ID, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL'));
/** PRINTZ reports a machine breakdown on the test order. */
const breakdown = () => handleEvent(envelope('print.delayed', { order_id: ORDER_ID, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ'));

/** The issue types of the notifications on a page of GET /notifications, with an optional query like `?is_read=false`. */
const listedTypes = async (query = ''): Promise<string[]> => {
  const res = await request(app).get(`/notifications${query}`);
  return res.body.data.map((notification: { exception_type: string }) => notification.exception_type);
};

/** Sets when the notification about an issue type was made, so a test decides which one is the newest. */
const setSentAt = (exceptionType: 'LOST_PACKAGE' | 'MACHINE_BREAKDOWN', sentAt: string) =>
  prisma.notification.updateMany({ where: { exception: { exceptionType } }, data: { sentAt: new Date(sentAt) } });

/** The id of the only notification. */
const onlyId = async () => (await prisma.notification.findFirstOrThrow()).notificationId;

beforeEach(async () => {
  await clearOrders(prisma);
  // A B2C order, so its issues send no B2B email
  await handleEvent(envelope('order.received', { ...orderReceived, customer_type: 'B2C', is_priority: false }));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for the list of notifications. */
describe('GET /notifications', () => {
  it('US-CT-27 AC2, AC3, AC4: says which order it is about, what the reason is and who is responsible', async () => {
    await lostPackage();

    const res = await request(app).get('/notifications');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          notification_id: expect.any(String),
          order_id: ORDER_ID,
          order_number: 'G4U-2026-000123',
          exception_type: 'LOST_PACKAGE',
          message: 'Test: LOST_PACKAGE',
          responsible_partner: 'DHL',
          is_read: false,
          sent_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
        },
      ],
      page: 1,
      page_size: 25,
      total: 1,
    });
  });

  it('lists the newest notification first', async () => {
    await lostPackage();
    await breakdown();

    await setSentAt('LOST_PACKAGE', '2026-12-18T10:00:00Z');
    await setSentAt('MACHINE_BREAKDOWN', '2026-12-18T09:00:00Z');
    expect(await listedTypes()).toEqual(['LOST_PACKAGE', 'MACHINE_BREAKDOWN']);

    await setSentAt('MACHINE_BREAKDOWN', '2026-12-18T11:00:00Z');
    expect(await listedTypes()).toEqual(['MACHINE_BREAKDOWN', 'LOST_PACKAGE']);
  });

  it('returns the page that is asked for, with the total of the whole list', async () => {
    await lostPackage();
    await breakdown();
    await setSentAt('LOST_PACKAGE', '2026-12-18T10:00:00Z');
    await setSentAt('MACHINE_BREAKDOWN', '2026-12-18T09:00:00Z');

    const res = await request(app).get('/notifications?page=2&page_size=1');

    expect(res.body).toMatchObject({ data: [{ exception_type: 'MACHINE_BREAKDOWN' }], page: 2, page_size: 1, total: 2 });
  });

  it('US-CT-27 AC5: filters on read or unread, and the total counts only those', async () => {
    await lostPackage();
    await breakdown();
    await prisma.notification.updateMany({ where: { exception: { exceptionType: 'LOST_PACKAGE' } }, data: { isRead: true } });

    expect((await request(app).get('/notifications?is_read=false')).body).toMatchObject({ data: [{ exception_type: 'MACHINE_BREAKDOWN' }], total: 1 });
    expect((await request(app).get('/notifications?is_read=true')).body).toMatchObject({ data: [{ exception_type: 'LOST_PACKAGE' }], total: 1 });
    expect(await listedTypes()).toHaveLength(2);
  });

  it('answers 400 VALIDATION_FAILED when is_read is not true or false', async () => {
    const res = await request(app).get('/notifications?is_read=no');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'is_read must be true or false.' } });
  });

  it('returns null as responsible partner for an issue from a sender that is not a supply chain partner', async () => {
    const exception = await prisma.orderException.create({
      data: {
        orderId: ORDER_ID,
        exceptionType: 'WRONG_ADDRESS',
        reason: 'Test',
        createdAt: new Date(),
        notification: { create: { message: 'Test', orderId: ORDER_ID } },
      },
    });

    const res = await request(app).get('/notifications');

    expect(exception.responsiblePartnerId).toBeNull();
    expect(res.body.data[0].responsible_partner).toBeNull();
  });
});

/** Tests for marking a notification as read. */
describe('PATCH /notifications/:notificationId', () => {
  /** Sends `body` for a notification. */
  const patch = (id: string, body: object) => request(app).patch(`/notifications/${id}`).send(body);

  it('US-CT-27 AC6: marks the notification as read and returns it', async () => {
    await lostPackage();

    const res = await patch(await onlyId(), { is_read: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, order_number: 'G4U-2026-000123', responsible_partner: 'DHL', is_read: true });
    expect(await listedTypes('?is_read=false')).toEqual([]);
  });

  it('marks a read notification as unread again', async () => {
    await lostPackage();
    await patch(await onlyId(), { is_read: true });

    expect((await patch(await onlyId(), { is_read: false })).body.is_read).toBe(false);
    expect(await listedTypes('?is_read=false')).toEqual(['LOST_PACKAGE']);
  });

  it('US-CT-27 AC5: tells every open page once, so the number of unread ones is right everywhere', async () => {
    await lostPackage();
    const otherBrowser = fakeConnection();
    subscribe(otherBrowser.res);

    await patch(await onlyId(), { is_read: true });
    // The second time changes nothing
    await patch(await onlyId(), { is_read: true });

    expect(otherBrowser.write.mock.calls).toEqual([['data: orders-changed\n\n']]);
    otherBrowser.close();
  });

  it.each([{}, { is_read: 'yes' }])('answers 400 VALIDATION_FAILED for %j and changes nothing', async (body) => {
    await lostPackage();

    const res = await patch(await onlyId(), body);

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringMatching(/^is_read: /) });
    expect(await listedTypes('?is_read=false')).toEqual(['LOST_PACKAGE']);
  });

  it('answers 404 NOT_FOUND for an unknown notification', async () => {
    const unknownId = '0c9d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f';

    const res = await patch(unknownId, { is_read: true });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Notification ${unknownId} not found.` } });
  });
});

/** Tests for US-CT-28: an order that is out of stock and also delayed by DHL has a notification for each problem. */
describe('US-CT-28 a notification for every issue', () => {
  /** The notification about one issue type, as the API returns it. */
  const notificationAbout = async (exceptionType: string) => {
    const res = await request(app).get('/notifications');
    return res.body.data.find((notification: { exception_type: string }) => notification.exception_type === exceptionType);
  };

  beforeEach(async () => {
    await handleEvent(envelope('stock.out_of_stock', { order_id: ORDER_ID, ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') }, 'WAREHOUSE'));
  });

  /** DHL reports that the parcel of the same order is stuck in customs. */
  const customsDelay = () =>
    handleEvent(envelope('shipment.delayed', { order_id: ORDER_ID, ...exceptionInfo('CUSTOMS_DELAY', 'TIME') }, 'DHL'));

  it('AC1: a second, different issue on the order gets its own notification', async () => {
    expect(await listedTypes()).toEqual(['OUT_OF_STOCK']);

    await customsDelay();

    // Sorted, because two notifications made at the same moment have no fixed order
    expect((await listedTypes()).sort()).toEqual(['CUSTOMS_DELAY', 'OUT_OF_STOCK']);
  });

  it('AC2: each notification shows its own reason and responsible company, about the same order', async () => {
    await customsDelay();

    expect(await notificationAbout('OUT_OF_STOCK')).toMatchObject({
      order_id: ORDER_ID,
      message: 'Test: OUT_OF_STOCK',
      responsible_partner: 'WAREHOUSE',
    });
    expect(await notificationAbout('CUSTOMS_DELAY')).toMatchObject({
      order_id: ORDER_ID,
      message: 'Test: CUSTOMS_DELAY',
      responsible_partner: 'DHL',
    });
  });

  it('AC3: marking one notification as read keeps the other unread', async () => {
    await customsDelay();
    const { notification_id } = await notificationAbout('OUT_OF_STOCK');

    await request(app).patch(`/notifications/${notification_id}`).send({ is_read: true });

    expect(await listedTypes('?is_read=true')).toEqual(['OUT_OF_STOCK']);
    expect(await listedTypes('?is_read=false')).toEqual(['CUSTOMS_DELAY']);
  });
});
