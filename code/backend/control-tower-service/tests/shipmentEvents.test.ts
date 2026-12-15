/**
 * Integration tests for US-CT-06: shipment events from DHL.
 *
 * Runs against a real SQLite database in `data/test-shipment-events.sqlite`.
 *
 * @module tests/shipmentEvents
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-shipment-events');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** The fields every DHL event has (ShipmentBase in products/api-message-design.md), for a leg of the test order. */
const shipment = (leg: string) => ({
  shipment_id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
  tracking_number: 'JVGL0612345678',
  request_id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
  leg,
  reference_type: 'ORDER',
  reference_id: ORDER_ID,
  is_redelivery: false,
});

/** The status of the test order. */
const statusOfOrder = async () => (await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } }))?.currentStatus;

beforeEach(async () => {
  await clearOrders(prisma);
  // Every test starts with an order that is ready to ship
  await handleEvent(envelope('order.received', orderReceived));
  await handleEvent(envelope('print.ready_to_ship', { order_id: ORDER_ID }, 'PRINTZ'));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-06: DHL moves an order along with its shipment events. */
describe('shipment events', () => {
  it('AC1: shipment.picked_up for the customer leg is saved on the order and changes the status to IN_TRANSIT', async () => {
    const event = envelope('shipment.picked_up', { ...shipment('PRINTZ_TO_CUSTOMER'), picked_up_at: '2026-11-29T09:00:00Z' }, 'DHL');

    await handleEvent(event);

    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({
      orderId: ORDER_ID,
    });
    expect(await statusOfOrder()).toBe('IN_TRANSIT');
  });

  it('AC4: a shipment event for the Warehouse → PRINTZ leg is saved in the event log of the order, but keeps the status', async () => {
    // The blank mugs going from the Warehouse to PRINTZ, for the same order
    const event = envelope('shipment.picked_up', { ...shipment('WAREHOUSE_TO_PRINTZ'), picked_up_at: '2026-11-27T09:00:00Z' }, 'DHL');

    await handleEvent(event);

    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({ orderId: ORDER_ID });
    expect(await statusOfOrder()).toBe('READY_TO_SHIP');
  });

  it('AC2: shipment.in_transit for the customer leg changes the status to IN_TRANSIT', async () => {
    // location is optional in the contract (products/api-message-design.md)
    await handleEvent(envelope('shipment.in_transit', { ...shipment('PRINTZ_TO_CUSTOMER'), location: 'Utrecht hub' }, 'DHL'));

    expect(await statusOfOrder()).toBe('IN_TRANSIT');
  });

  it('AC3: shipment.delivered for the customer leg changes the status to DELIVERED', async () => {
    await handleEvent(envelope('shipment.delivered', { ...shipment('PRINTZ_TO_CUSTOMER'), delivered_at: '2026-11-30T11:00:00Z' }, 'DHL'));

    expect(await statusOfOrder()).toBe('DELIVERED');
  });
});
