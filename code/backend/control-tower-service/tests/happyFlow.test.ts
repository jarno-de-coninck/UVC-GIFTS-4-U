/**
 * Integration tests for US-CT-07: the order status follows the happy flow,
 * and for US-CT-41: the Control Tower ends with the same status as the partners.
 *
 * Runs against a real SQLite database in `data/test-happy-flow.sqlite`.
 *
 * @module tests/happyFlow
 */
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, OCCURRED_AT, ORDER_ID } from './helpers/events.js';
import type { EventEnvelope } from '../src/events.js';
// Only the enum values, not the client, so this import can come before the test database exists
import { OrderStatus } from '../src/generated/prisma/enums.js';

createTestDatabase('test-happy-flow');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/**
 * The happy flow events after order.received, each with its producer and the status it sets,
 * as in the status table of products/api-message-design.md.
 */
const HAPPY_FLOW: [string, EventEnvelope['producer'], OrderStatus][] = [
  ['stock.reserved', 'WAREHOUSE', 'STOCK_RESERVED'],
  ['print.requested', 'WAREHOUSE', 'SENT_TO_PRINT'],
  ['print.started', 'PRINTZ', 'PRINTING'],
  ['print.ready_to_ship', 'PRINTZ', 'READY_TO_SHIP'],
  ['shipment.in_transit', 'DHL', 'IN_TRANSIT'],
  ['shipment.delivered', 'DHL', 'DELIVERED'],
];

/** The status of the test order. */
const statusOfOrder = async () => (await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } }))?.currentStatus;

beforeEach(async () => {
  await clearOrders(prisma);
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-07: the status only moves forward through the happy flow. */
describe('happy flow', () => {
  it('AC2: each of the seven happy flow events sets the matching status', async () => {
    // order.received, from beforeEach
    expect(await statusOfOrder()).toBe('ORDER_RECEIVED');

    for (const [eventType, producer, status] of HAPPY_FLOW) {
      // The leg is only read by the shipment events
      await handleEvent(envelope(eventType, { order_id: ORDER_ID, leg: 'PRINTZ_TO_CUSTOMER' }, producer));

      expect(await statusOfOrder()).toBe(status);
    }
  });

  it.each([
    ['print.completed, the "printed" event', envelope('print.completed', { order_id: ORDER_ID }, 'PRINTZ')],
    ['shipment.registered', envelope('shipment.registered', { order_id: ORDER_ID, leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL')],
    [
      'an issue (print.delayed)',
      envelope('print.delayed', { order_id: ORDER_ID, print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', is_reprint: false, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ'),
    ],
  ])('AC4: %s keeps the status', async (_name, event) => {
    // Printing, so an event that wrongly moves the order on to ready to ship or in transit fails
    await handleEvent(envelope('print.started', { order_id: ORDER_ID }, 'PRINTZ'));

    await handleEvent(event);

    expect(await statusOfOrder()).toBe('PRINTING');
  });

  it('AC3: the statuses are declared in happy flow order, which setStatus relies on', () => {
    // The status table of products/api-message-design.md. A status added in the wrong place in schema.prisma fails here
    expect(Object.values(OrderStatus)).toEqual([
      'ORDER_RECEIVED', 'STOCK_RESERVED', 'SENT_TO_PRINT', 'PRINTING', 'READY_TO_SHIP', 'IN_TRANSIT', 'DELIVERED',
    ]);
  });

  it('AC3: a late stock.reserved keeps the status printing, and is still saved in the event log', async () => {
    await handleEvent(envelope('print.started', { order_id: ORDER_ID }, 'PRINTZ'));
    const late = envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE');

    await handleEvent(late);

    expect(await statusOfOrder()).toBe('PRINTING');
    expect(await prisma.orderEvent.findUnique({ where: { eventId: late.event_id } })).not.toBeNull();
  });
});

/**
 * Sends the happy flow event at `index` of HAPPY_FLOW, `index + 1` minutes after order.received,
 * so every event has its own moment, as from a real partner.
 */
const sendStep = (index: number) => {
  const [eventType, producer] = HAPPY_FLOW[index];
  const occurredAt = new Date(Date.parse(OCCURRED_AT) + (index + 1) * 60_000).toISOString();
  // The leg is only read by the shipment events
  return handleEvent({ ...envelope(eventType, { order_id: ORDER_ID, leg: 'PRINTZ_TO_CUSTOMER' }, producer), occurred_at: occurredAt });
};

/** The moment of the last happy flow event, shipment.delivered from DHL. */
const DELIVERED_AT = new Date(Date.parse(OCCURRED_AT) + HAPPY_FLOW.length * 60_000);

/** Tests for US-CT-41: the Control Tower ends with the same status as the partners. */
describe('consistency with the partners', () => {
  it('AC1: after the whole happy flow the order has the status and the time of the partner that reported last', async () => {
    for (const index of HAPPY_FLOW.keys()) await sendStep(index);

    const order = await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });
    // DHL reported last: the parcel is delivered
    expect(order?.currentStatus).toBe('DELIVERED');
    expect(order?.lastUpdatedAt).toEqual(DELIVERED_AT);
  });

  it.each([
    ['in reverse', [5, 4, 3, 2, 1, 0]],
    // print.requested first, delivered halfway and print.started last
    ['mixed up', [1, 0, 5, 3, 4, 2]],
  ])('AC2: happy flow events that arrive %s still end with the status and the time of the last step', async (_name, order) => {
    for (const index of order) await sendStep(index);

    const saved = await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });
    expect(saved?.currentStatus).toBe('DELIVERED');
    expect(saved?.lastUpdatedAt).toEqual(DELIVERED_AT);
    // No event is lost: order.received and all six happy flow events are in the event log
    expect(await prisma.orderEvent.count({ where: { orderId: ORDER_ID } })).toBe(HAPPY_FLOW.length + 1);
  });

  it('AC3: after a restart, a message that arrives again and the events that waited in the queue end with the right status', async () => {
    const reserved = { ...envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE'), occurred_at: new Date(Date.parse(OCCURRED_AT) + 60_000).toISOString() };
    await handleEvent(reserved);

    // The Control Tower went down before its ack, so RabbitMQ delivers stock.reserved again after the restart,
    // followed by everything the partners published while it was down, waiting in the durable queue
    // The skip is logged as info (US-CT-39 AC5); silenced here, so the test output stays clean
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});
    await expect(handleEvent(reserved)).resolves.toBeUndefined();
    // Before the restore, which also forgets the calls
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Skipped duplicate event'));
    info.mockRestore();
    for (const index of HAPPY_FLOW.keys()) if (index > 0) await sendStep(index);

    const order = await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });
    expect(order?.currentStatus).toBe('DELIVERED');
    expect(order?.lastUpdatedAt).toEqual(DELIVERED_AT);
    // Every event once: the message that arrived twice is not saved twice
    expect(await prisma.orderEvent.count({ where: { orderId: ORDER_ID } })).toBe(HAPPY_FLOW.length + 1);
  });
});
