/**
 * Integration tests for US-CT-07: the order status follows the happy flow.
 *
 * Runs against a real SQLite database in `data/test-happy-flow.sqlite`.
 *
 * @module tests/happyFlow
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';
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
