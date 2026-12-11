/**
 * Integration tests for Epic C: exceptions reported by the partners.
 *
 * Runs against a real SQLite database in `data/test-exceptions.sqlite`.
 *
 * @module tests/exceptions
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from './helpers/events.js';
import type { EventEnvelope, ExceptionEvent } from '../src/events.js';

createTestDatabase('test-exceptions');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { transitDaysSchema } = await import('../src/handleException.js');

/** The exceptions of the test order, oldest first. */
const exceptionsOfOrder = () =>
  prisma.orderException.findMany({ where: { orderId: ORDER_ID }, orderBy: { createdAt: 'asc' } });

/** A partner reports an issue of `exceptionType` on the test order with `eventType`, about its SKU TSH-WHT-M-001. */
const report = (eventType: string, producer: EventEnvelope['producer'], exceptionType: ExceptionEvent['exception']['exception_type']) =>
  handleEvent(envelope(eventType, { order_id: ORDER_ID, sku: 'TSH-WHT-M-001', ...exceptionInfo(exceptionType, 'TIME') }, producer));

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
    await handleEvent(
      envelope(
        'stock.out_of_stock',
        {
          order_id: ORDER_ID,
          sku: 'TSH-WHT-M-001',
          quantity_requested: 2,
          quantity_available: 0,
          ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY'),
        },
        'WAREHOUSE',
      ),
    );

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'OUT_OF_STOCK', reason: 'Test: OUT_OF_STOCK', followUpStatus: 'OPEN' }),
    ]);
  });

  it('AC2: a customs delay from DHL saves a CUSTOMS_DELAY issue on the order', async () => {
    await report('shipment.delayed', 'DHL', 'CUSTOMS_DELAY');

    expect((await exceptionsOfOrder()).map((issue) => issue.exceptionType)).toEqual(['CUSTOMS_DELAY']);
  });
});

/** Tests for US-CT-17: a PRINTZ delay gives its orders a revised delivery date. */
describe('US-CT-17 revised delivery date of a PRINTZ delay', () => {
  it('AC1: print.delayed saves the new ready date plus the DHL transit time', async () => {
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

    expect(await exceptionsOfOrder()).toEqual([
      expect.objectContaining({ exceptionType: 'MACHINE_BREAKDOWN', revisedDeliveryDate: new Date('2026-12-05T12:00:00Z') }),
    ]);
  });

  it('a delay without a revised_date still saves the exception, without a date', async () => {
    await handleEvent(
      envelope(
        'print.delayed',
        {
          print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09',
          order_id: ORDER_ID,
          is_reprint: false,
          ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME'),
        },
        'PRINTZ',
      ),
    );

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
      shipment_id: '6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d',
      tracking_number: 'JVGL0612345678',
      request_id: '1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b',
      leg,
      reference_type: 'ORDER',
      reference_id: ORDER_ID,
      is_redelivery: false,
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
