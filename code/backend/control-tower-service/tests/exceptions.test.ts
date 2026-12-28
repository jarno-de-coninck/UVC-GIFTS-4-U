/**
 * Integration tests for Epic C: exceptions reported by the partners.
 *
 * Runs against a real SQLite database in `data/test-exceptions.sqlite`.
 *
 * @module tests/exceptions
 */
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from './helpers/events.js';
import type { EventEnvelope, ExceptionEvent } from '../src/events.js';

createTestDatabase('test-exceptions');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { transitDaysSchema } = await import('../src/handleException.js');

/** The exceptions of the test order with their responsible partner, oldest first. */
const exceptionsOfOrder = () =>
  prisma.orderException.findMany({ where: { orderId: ORDER_ID }, orderBy: { createdAt: 'asc' }, include: { responsiblePartner: true } });

/** A partner reports `exception` on the test order with `eventType`; `data` holds the other fields of that message. */
const report = (eventType: string, producer: EventEnvelope['producer'], exception: ExceptionEvent, data: Record<string, unknown> = {}) =>
  handleEvent(envelope(eventType, { order_id: ORDER_ID, ...data, ...exception }, producer));

/** The fields of a print.delayed besides its exception, as described in products/api-message-design.md. */
const printJob = { print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', is_reprint: false };

/** The fields of a shipment event besides its exception (ShipmentBase in products/api-message-design.md), on the leg to the customer. */
const shipment = {
  shipment_id: '6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d',
  tracking_number: 'JVGL0612345678',
  request_id: '1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b',
  leg: 'PRINTZ_TO_CUSTOMER',
  reference_type: 'ORDER',
  reference_id: ORDER_ID,
  is_redelivery: false,
};

beforeEach(async () => {
  await clearOrders(prisma);
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-08: every exception a partner reports is saved on its order. */
describe('US-CT-08 register exceptions', () => {
  it('AC1: stock.out_of_stock saves an OUT_OF_STOCK exception on the order', async () => {
    await report('stock.out_of_stock', 'WAREHOUSE', exceptionInfo('OUT_OF_STOCK', 'QUANTITY'), {
      sku: 'TSH-WHT-M-001',
      quantity_requested: 2,
      quantity_available: 0,
    });

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'OUT_OF_STOCK', reason: 'Test: OUT_OF_STOCK', followUpStatus: 'OPEN' }),
    ]);
  });

  it('AC2: a customs delay from DHL saves a CUSTOMS_DELAY issue on the order', async () => {
    await report('shipment.delayed', 'DHL', exceptionInfo('CUSTOMS_DELAY', 'TIME'));

    expect((await exceptionsOfOrder()).map((issue) => issue.exceptionType)).toEqual(['CUSTOMS_DELAY']);
  });

  // Every message with the dimension and fields of products/api-message-design.md; a delay also has its revised_date
  it.each([
    { ac: 'AC3', eventType: 'print.delayed', producer: 'PRINTZ', exception: exceptionInfo('MACHINE_BREAKDOWN', 'TIME', '2026-12-03T12:00:00Z'), data: printJob },
    { ac: 'AC4', eventType: 'shipment.delayed', producer: 'DHL', exception: exceptionInfo('VEHICLE_SHORTAGE', 'QUANTITY', '2026-12-04T12:00:00Z'), data: shipment },
    { ac: 'AC5', eventType: 'shipment.delayed', producer: 'DHL', exception: exceptionInfo('STAFF_UNAVAILABLE', 'QUANTITY', '2026-12-04T12:00:00Z'), data: shipment },
    { ac: 'AC6', eventType: 'shipment.failed', producer: 'DHL', exception: exceptionInfo('FAILED_DELIVERY', 'TIME'), data: shipment },
    { ac: 'AC7', eventType: 'shipment.failed', producer: 'DHL', exception: exceptionInfo('LOST_PACKAGE', 'QUANTITY'), data: shipment },
    { ac: 'AC8', eventType: 'shipment.failed', producer: 'DHL', exception: exceptionInfo('WRONG_ADDRESS', 'QUALITY'), data: shipment },
  ] as const)(
    '$ac: $eventType from $producer saves a $exception.exception.exception_type issue on the order',
    async ({ eventType, producer, exception, data }) => {
      await report(eventType, producer, exception, data);

      expect(await exceptionsOfOrder()).toEqual([
        expect.objectContaining({ exceptionType: exception.exception.exception_type, reason: exception.exception.reason, followUpStatus: 'OPEN' }),
      ]);
    },
  );

  it('AC9: an issue does not change the happy flow status of the order', async () => {
    await handleEvent(envelope('print.requested', { order_id: ORDER_ID }, 'WAREHOUSE'));

    await report('print.delayed', 'PRINTZ', exceptionInfo('MACHINE_BREAKDOWN', 'TIME', '2026-12-03T12:00:00Z'), printJob);

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toMatchObject({ currentStatus: 'SENT_TO_PRINT' });
    expect(await exceptionsOfOrder()).toHaveLength(1);
  });

  it('AC10: an issue for an unknown order saves no issue and no order, and logs a warning', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    try {
      // reference_id too, so every field of the message is about the unknown order
      await handleEvent(
        envelope('shipment.failed', { ...shipment, reference_id: unknownOrderId, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL', unknownOrderId),
      );

      expect(await prisma.orderException.count()).toBe(0);
      // Only the order from beforeEach
      expect(await prisma.trackedOrder.count()).toBe(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(unknownOrderId));
    } finally {
      warn.mockRestore();
    }
  });
});

/** Tests for US-CT-27 AC1: every issue on an order gets a notification. */
describe('US-CT-27 notifications', () => {
  it('AC1: an issue saves one unread notification with the reason, made right away', async () => {
    const before = new Date();

    await report('shipment.failed', 'DHL', exceptionInfo('LOST_PACKAGE', 'QUANTITY'), shipment);

    const [issue] = await exceptionsOfOrder();
    const notifications = await prisma.notification.findMany();
    expect(notifications).toEqual([expect.objectContaining({ exceptionId: issue.exceptionId, message: 'Test: LOST_PACKAGE', isRead: false })]);
    // Not the time of the event, which can arrive late
    expect(notifications[0].sentAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(notifications[0].sentAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('AC1: an issue that arrives twice saves one notification', async () => {
    const event = envelope('shipment.failed', { ...shipment, ...exceptionInfo('LOST_PACKAGE', 'QUANTITY') }, 'DHL');
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});
    try {
      await handleEvent(event);
      await handleEvent(event);
    } finally {
      info.mockRestore();
    }

    expect(await prisma.notification.count()).toBe(1);
  });

  it('saves no notification for a normal event', async () => {
    await handleEvent(envelope('print.started', { order_id: ORDER_ID, ...printJob }, 'PRINTZ'));

    expect(await prisma.notification.count()).toBe(0);
  });
});

/** Tests for US-CT-10: the partner that reports an issue is responsible for it. */
describe('US-CT-10 responsible partner', () => {
  it.each([
    { ac: 'AC1', eventType: 'stock.out_of_stock', producer: 'WAREHOUSE', exception: exceptionInfo('OUT_OF_STOCK', 'QUANTITY'), data: { sku: 'TSH-WHT-M-001', quantity_requested: 2, quantity_available: 0 } },
    { ac: 'AC2', eventType: 'print.delayed', producer: 'PRINTZ', exception: exceptionInfo('MACHINE_BREAKDOWN', 'TIME'), data: printJob },
    { ac: 'AC3', eventType: 'shipment.failed', producer: 'DHL', exception: exceptionInfo('LOST_PACKAGE', 'QUANTITY'), data: shipment },
  ] as const)('$ac: an issue from $producer has $producer as responsible partner', async ({ eventType, producer, exception, data }) => {
    await report(eventType, producer, exception, data);

    expect((await exceptionsOfOrder()).map((issue) => issue.responsiblePartner?.name)).toEqual([producer]);
  });

  it('AC5: an issue from a sender that is not a supply chain partner gets no partner, and logs a warning', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await report('shipment.failed', 'WEBSHOP', exceptionInfo('WRONG_ADDRESS', 'QUALITY'), shipment);

      // Still saved, so the issue is not lost; the overview shows "Unknown" as its partner
      expect(await exceptionsOfOrder()).toEqual([expect.objectContaining({ exceptionType: 'WRONG_ADDRESS', responsiblePartner: null })]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('from WEBSHOP has no known responsible partner'));
    } finally {
      warn.mockRestore();
    }
  });

  it('logs no warning for an issue from a supply chain partner', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await report('shipment.failed', 'DHL', exceptionInfo('LOST_PACKAGE', 'QUANTITY'), shipment);

      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

/** Tests for US-CT-17: a PRINTZ delay gives its orders a revised delivery date. */
describe('US-CT-17 revised delivery date of a PRINTZ delay', () => {
  it('AC1: print.delayed saves the new ready date plus the DHL transit time', async () => {
    await report('print.delayed', 'PRINTZ', exceptionInfo('MACHINE_BREAKDOWN', 'TIME', '2026-12-03T12:00:00Z'), printJob);

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'MACHINE_BREAKDOWN', revisedDeliveryDate: new Date('2026-12-05T12:00:00Z') }),
    ]);
  });

  it('a delay without a revised_date still saves the exception, without a date', async () => {
    await report('print.delayed', 'PRINTZ', exceptionInfo('MACHINE_BREAKDOWN', 'TIME'), printJob);

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'MACHINE_BREAKDOWN', revisedDeliveryDate: null }),
    ]);
  });

  it('DHL_TRANSIT_DAYS is 2 days when not set and must be a whole number', () => {
    expect(transitDaysSchema.parse(undefined)).toBe(2);
    expect(transitDaysSchema.parse('3')).toBe(3);
    for (const wrong of ['', 'two', '1.5', '-1']) {
      expect(() => transitDaysSchema.parse(wrong)).toThrow('DHL_TRANSIT_DAYS must be a whole number of days');
    }
  });
});

/** A shipment.delayed of the test order on `leg`, as described in products/api-message-design.md: a customs delay until 9 Dec 12:00. */
const customsDelay = (leg: 'WAREHOUSE_TO_PRINTZ' | 'PRINTZ_TO_CUSTOMER') =>
  envelope(
    'shipment.delayed',
    {
      ...shipment,
      leg,
      exception: { exception_type: 'CUSTOMS_DELAY', problem_dimension: 'TIME', reason: 'Customs', revised_date: '2026-12-09T12:00:00Z' },
    },
    'DHL',
  );

/** Tests for US-CT-18: a DHL delay gives its order a revised delivery date. */
describe('US-CT-18 revised delivery date of a DHL delay', () => {
  it('AC1: a customs delay saves the revised date and the reason, without adding transit time', async () => {
    // On the leg to the customer, DHL's revised_date is already the delivery date
    await handleEvent(customsDelay('PRINTZ_TO_CUSTOMER'));

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({
        exceptionType: 'CUSTOMS_DELAY',
        reason: 'Customs',
        revisedDeliveryDate: new Date('2026-12-09T12:00:00Z'),
      }),
    ]);
  });

  it('a delay on the leg to PRINTZ saves the exception, but no revised delivery date', async () => {
    // There the date is when the blank products reach PRINTZ, not when the customer gets the order
    await handleEvent(customsDelay('WAREHOUSE_TO_PRINTZ'));

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'CUSTOMS_DELAY', revisedDeliveryDate: null }),
    ]);
  });
});

/** Tests for US-CT-19: an order that can't be delivered in 5 days shows why. */
describe('US-CT-19 not within 5 days', () => {
  it('AC2: stock.out_of_stock saves the SKU that is short on the issue', async () => {
    await report('stock.out_of_stock', 'WAREHOUSE', exceptionInfo('OUT_OF_STOCK', 'QUANTITY'), {
      sku: 'TSH-WHT-M-001',
      quantity_requested: 2,
      quantity_available: 0,
    });

    expect(await exceptionsOfOrder()).toEqual([expect.objectContaining({ exceptionType: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' })]);
  });

  it('AC2: an issue without a SKU, such as a delay, saves no SKU', async () => {
    await report('print.delayed', 'PRINTZ', exceptionInfo('MACHINE_BREAKDOWN', 'TIME'), printJob);

    expect(await exceptionsOfOrder()).toEqual([expect.objectContaining({ exceptionType: 'MACHINE_BREAKDOWN', sku: null })]);
  });
});
