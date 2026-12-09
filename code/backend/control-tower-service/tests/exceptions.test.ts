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

createTestDatabase('test-exceptions');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');
const { transitDaysSchema } = await import('../src/handleException.js');

/** The exceptions of the test order, oldest first. */
const exceptionsOfOrder = () =>
  prisma.orderException.findMany({ where: { orderId: ORDER_ID }, orderBy: { createdAt: 'asc' } });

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
