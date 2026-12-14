/**
 * Integration tests for US-CT-24: restock orders of the Warehouse at Hong Kong Novelty Goods.
 *
 * Runs against a real SQLite database in `data/test-restock.sqlite`.
 *
 * @module tests/restock
 */
import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID, OCCURRED_AT } from './helpers/events.js';

createTestDatabase('test-restock');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** Restock events use the restock order id as correlation_id. */
const RESTOCK_ORDER_ID = '8d3f2b1a-6c4e-4a9b-b7d2-3e5f7a9c1b24';

/** A restock.ordered event for 500 mugs, complete as in products/api-message-design.md. */
const restockOrdered = (quantityOrdered = 500) =>
  envelope(
    'restock.ordered',
    {
      restock_order_id: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantity_ordered: quantityOrdered,
      trigger_type: 'AUTOMATIC',
      requested_delivery_date: '2026-12-10T14:03:00Z',
    },
    'WAREHOUSE',
    RESTOCK_ORDER_ID,
  );

/** The test restock order as saved. */
const savedRestock = () => prisma.restockOrder.findUnique({ where: { restockOrderId: RESTOCK_ORDER_ID } });

beforeEach(async () => {
  // Also the customer orders, for the tests that check a restock shipment leaves them alone
  await clearOrders(prisma);
  await prisma.restockOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-24 AC1: the Warehouse publishes a restock order. */
describe('restock.ordered', () => {
  it('AC1: saves the restock order with its SKU, quantity and status ORDERED', async () => {
    await handleEvent(restockOrdered());

    expect(await savedRestock()).toEqual({
      restockOrderId: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantityOrdered: 500,
      status: 'ORDERED',
      // Hong Kong Novelty Goods has not confirmed it yet
      expectedDeliveryDate: null,
      delayReason: null,
      lastUpdatedAt: new Date(OCCURRED_AT),
    });
  });

  it('keeps the saved restock order when the same restock order arrives again', async () => {
    await handleEvent(restockOrdered(500));

    // A new event_id, so handleEvent doesn't skip it as an already processed event
    await handleEvent(restockOrdered(999));

    expect(await prisma.restockOrder.findMany()).toEqual([expect.objectContaining({ quantityOrdered: 500 })]);
  });

  it('saves nothing for a restock order without a quantity', async () => {
    const event = restockOrdered();
    delete event.data.quantity_ordered;

    await expect(handleEvent(event)).rejects.toThrow();

    expect(await prisma.restockOrder.count()).toBe(0);
  });
});

/** When Hong Kong Novelty Goods confirms the test restock order: one hour after it was ordered, unless given. */
const CONFIRMED_AT = '2026-11-26T15:03:00Z';

/** A restock.confirmed event of Hong Kong Novelty Goods, complete as in products/api-message-design.md. */
const restockConfirmed = (occurredAt = CONFIRMED_AT, expectedDeliveryDate = '2026-12-10T12:00:00Z') => ({
  ...envelope(
    'restock.confirmed',
    {
      restock_order_id: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantity_ordered: 500,
      expected_delivery_date: expectedDeliveryDate,
    },
    'HK_EXPORT',
    RESTOCK_ORDER_ID,
  ),
  occurred_at: occurredAt,
});

/** When DHL reports on the restock shipment: after it was confirmed, unless given. */
const SHIPPED_AT = '2026-12-05T09:00:00Z';

/**
 * A DHL shipment event on the restock leg from Hong Kong to the Warehouse, with the ShipmentBase fields
 * of products/api-message-design.md. Like every restock event, its correlation_id is the restock order id.
 */
const dhlRestockEvent = (eventType: string, occurredAt = SHIPPED_AT, data: Record<string, unknown> = {}) => ({
  ...envelope(
    eventType,
    {
      shipment_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
      tracking_number: 'JVGL0698765432',
      request_id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
      leg: 'SUPPLIER_TO_WAREHOUSE',
      reference_type: 'RESTOCK_ORDER',
      reference_id: RESTOCK_ORDER_ID,
      is_redelivery: false,
      ...data,
    },
    'DHL',
    RESTOCK_ORDER_ID,
  ),
  occurred_at: occurredAt,
});

/** Tests for US-CT-24 AC2: Hong Kong Novelty Goods confirms a restock order. */
describe('restock.confirmed', () => {
  it('AC2: saves the expected delivery date and changes the status to CONFIRMED', async () => {
    await handleEvent(restockOrdered());

    await handleEvent(restockConfirmed());

    expect(await savedRestock()).toMatchObject({
      status: 'CONFIRMED',
      expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'),
      lastUpdatedAt: new Date(CONFIRMED_AT),
    });
  });

  it('AC2: saves the confirmed restock order when the confirmation arrives before restock.ordered', async () => {
    await handleEvent(restockConfirmed());

    // The late restock.ordered must not move the status back
    await handleEvent(restockOrdered());

    expect(await savedRestock()).toEqual({
      restockOrderId: RESTOCK_ORDER_ID,
      sku: 'MUG-WHT-330ML-001',
      quantityOrdered: 500,
      status: 'CONFIRMED',
      expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'),
      delayReason: null,
      lastUpdatedAt: new Date(CONFIRMED_AT),
    });
  });

  it('AC2: keeps the confirmation when restock.ordered is handled at the same time', async () => {
    // RabbitMQ delivers both almost at once, and the consumer handles messages in parallel
    await Promise.all([handleEvent(restockConfirmed()), handleEvent(restockOrdered())]);

    expect(await savedRestock()).toMatchObject({ status: 'CONFIRMED', expectedDeliveryDate: new Date('2026-12-10T12:00:00Z') });
  });

  it('AC2: keeps IN_TRANSIT but still saves the expected date when the confirmation arrives after DHL', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    await handleEvent(restockConfirmed());

    expect(await savedRestock()).toMatchObject({
      status: 'IN_TRANSIT',
      expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'),
      lastUpdatedAt: new Date(SHIPPED_AT),
    });
  });

  it('AC2: saves the newest date when the confirmation arrives twice', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed());

    // A new event_id, so handleEvent doesn't skip it as an already processed event
    await handleEvent(restockConfirmed('2026-11-27T09:00:00Z', '2026-12-12T12:00:00Z'));

    expect(await savedRestock()).toMatchObject({ status: 'CONFIRMED', expectedDeliveryDate: new Date('2026-12-12T12:00:00Z') });
  });

  it('changes nothing for a confirmation without a valid expected delivery date', async () => {
    await handleEvent(restockOrdered());

    await expect(handleEvent(restockConfirmed(CONFIRMED_AT, 'next week'))).rejects.toThrow();

    expect(await savedRestock()).toMatchObject({ status: 'ORDERED', expectedDeliveryDate: null });
  });
});

/** When Hong Kong Novelty Goods delays the test restock order: two days after the confirmation, unless given. */
const DELAYED_AT = '2026-11-28T10:00:00Z';

/** A restock.delayed event of Hong Kong Novelty Goods with a dispatch delay, complete as in products/api-message-design.md. */
const restockDelayed = (occurredAt = DELAYED_AT, revisedDate = '2026-12-17T12:00:00Z') => ({
  ...envelope(
    'restock.delayed',
    { restock_order_id: RESTOCK_ORDER_ID, sku: 'MUG-WHT-330ML-001', ...exceptionInfo('DISPATCH_DELAY', 'TIME', revisedDate) },
    'HK_EXPORT',
    RESTOCK_ORDER_ID,
  ),
  occurred_at: occurredAt,
});

/** Tests for US-CT-24 AC3: Hong Kong Novelty Goods delays a restock order. */
describe('restock.delayed', () => {
  it('AC3: replaces the expected delivery date with the revised date and saves the reason, keeping the status', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed());

    await handleEvent(restockDelayed());

    expect(await savedRestock()).toMatchObject({
      status: 'CONFIRMED',
      expectedDeliveryDate: new Date('2026-12-17T12:00:00Z'),
      delayReason: 'Test: DISPATCH_DELAY',
      lastUpdatedAt: new Date(DELAYED_AT),
    });
  });

  it('AC3: saves the newest date when the restock order is delayed again', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed());
    await handleEvent(restockDelayed());

    await handleEvent(restockDelayed('2026-12-01T10:00:00Z', '2026-12-24T12:00:00Z'));

    expect(await savedRestock()).toMatchObject({ expectedDeliveryDate: new Date('2026-12-24T12:00:00Z') });
  });

  it('AC3: keeps the revised date, but still confirms, when the confirmation arrives after the delay', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockDelayed());

    // Older than the delay, so its first date must not undo the revised one
    await handleEvent(restockConfirmed());

    expect(await savedRestock()).toMatchObject({
      status: 'CONFIRMED',
      expectedDeliveryDate: new Date('2026-12-17T12:00:00Z'),
      delayReason: 'Test: DISPATCH_DELAY',
    });
  });

  it('AC3: changes nothing when the delay is older than the saved state', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed('2026-12-01T10:00:00Z'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(restockDelayed());

    expect(await savedRestock()).toMatchObject({ expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'), delayReason: null });
    warn.mockRestore();
  });

  it('saves nothing and warns for a delay of a restock order that is not saved', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(restockDelayed());

    // restock.delayed has no quantity, so it cannot save the restock order itself
    expect(await prisma.restockOrder.count()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(RESTOCK_ORDER_ID));
    warn.mockRestore();
  });

  it('changes nothing for a delay without a revised date', async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed());
    // exceptionInfo without a date leaves out revised_date
    const event = { ...restockDelayed(), data: { restock_order_id: RESTOCK_ORDER_ID, ...exceptionInfo('DISPATCH_DELAY', 'TIME') } };

    await expect(handleEvent(event)).rejects.toThrow();

    expect(await savedRestock()).toMatchObject({ expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'), delayReason: null });
  });
});

/** Tests for US-CT-24 AC4 and AC5: DHL brings the restock order from Hong Kong to the Warehouse. */
describe('DHL on the restock leg', () => {
  beforeEach(async () => {
    await handleEvent(restockOrdered());
    await handleEvent(restockConfirmed());
  });

  // DHL picks the restock order up before its first in transit scan: once DHL has it, it is on its way
  it.each(['shipment.picked_up', 'shipment.in_transit'])('AC4: %s changes the status of the restock order to IN_TRANSIT', async (eventType) => {
    await handleEvent(dhlRestockEvent(eventType));

    expect(await savedRestock()).toMatchObject({ status: 'IN_TRANSIT', lastUpdatedAt: new Date(SHIPPED_AT) });
  });

  it('AC5: shipment.delivered changes the status of the restock order to DELIVERED', async () => {
    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    await handleEvent(dhlRestockEvent('shipment.delivered', '2026-12-09T15:00:00Z', { delivered_at: '2026-12-09T15:00:00Z' }));

    expect(await savedRestock()).toMatchObject({ status: 'DELIVERED' });
  });

  it('a DHL delay saves the revised date and reason on the restock order, not as an issue of a customer order', async () => {
    await handleEvent(
      dhlRestockEvent('shipment.delayed', SHIPPED_AT, exceptionInfo('CUSTOMS_DELAY', 'TIME', '2026-12-23T12:00:00Z')),
    );

    expect(await savedRestock()).toMatchObject({
      status: 'CONFIRMED',
      expectedDeliveryDate: new Date('2026-12-23T12:00:00Z'),
      delayReason: 'Test: CUSTOMS_DELAY',
    });
    expect(await prisma.orderException.count()).toBe(0);
  });

  it('a DHL failure saves the reason and keeps the expected date when DHL gives no new one', async () => {
    await handleEvent(dhlRestockEvent('shipment.failed', SHIPPED_AT, exceptionInfo('LOST_PACKAGE', 'QUANTITY')));

    expect(await savedRestock()).toMatchObject({ expectedDeliveryDate: new Date('2026-12-10T12:00:00Z'), delayReason: 'Test: LOST_PACKAGE' });
    expect(await prisma.orderException.count()).toBe(0);
  });

  it('keeps DELIVERED when a late in_transit arrives after delivered', async () => {
    await handleEvent(dhlRestockEvent('shipment.delivered', '2026-12-09T15:00:00Z'));

    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    expect(await savedRestock()).toMatchObject({ status: 'DELIVERED', lastUpdatedAt: new Date('2026-12-09T15:00:00Z') });
  });

  it('keeps IN_TRANSIT when a late restock.confirmed arrives after in_transit', async () => {
    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    await handleEvent(restockConfirmed(CONFIRMED_AT, '2026-12-12T12:00:00Z'));

    expect(await savedRestock()).toMatchObject({ status: 'IN_TRANSIT', expectedDeliveryDate: new Date('2026-12-10T12:00:00Z') });
  });

  it('a late in_transit still moves the order forward and keeps the newer delay', async () => {
    await handleEvent(
      dhlRestockEvent('shipment.delayed', '2026-12-06T09:00:00Z', exceptionInfo('CUSTOMS_DELAY', 'TIME', '2026-12-23T12:00:00Z')),
    );

    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    expect(await savedRestock()).toMatchObject({
      status: 'IN_TRANSIT',
      expectedDeliveryDate: new Date('2026-12-23T12:00:00Z'),
      lastUpdatedAt: new Date('2026-12-06T09:00:00Z'),
    });
  });

  it('saves nothing and warns for a DHL event of a restock order that is not saved', async () => {
    await prisma.restockOrder.deleteMany();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(dhlRestockEvent('shipment.in_transit'));

    // A DHL event has no SKU or quantity, so it cannot save the restock order itself
    expect(await prisma.restockOrder.count()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(RESTOCK_ORDER_ID));
    warn.mockRestore();
  });

  it('US-CT-06 AC5: changes no customer order', async () => {
    await handleEvent(envelope('order.received', orderReceived));

    await handleEvent(dhlRestockEvent('shipment.in_transit'));
    await handleEvent(dhlRestockEvent('shipment.delayed', SHIPPED_AT, exceptionInfo('CUSTOMS_DELAY', 'TIME', '2026-12-23T12:00:00Z')));
    await handleEvent(dhlRestockEvent('shipment.delivered', '2026-12-09T15:00:00Z'));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toMatchObject({
      currentStatus: 'ORDER_RECEIVED',
      lastUpdatedAt: new Date(OCCURRED_AT),
    });
    expect(await prisma.orderException.count()).toBe(0);
  });
});
