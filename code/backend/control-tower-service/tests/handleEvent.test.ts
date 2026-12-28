/**
 * Integration tests for {@link handleEvent}: message in, database updated.
 *
 * Runs against a real SQLite database in `data/test-handle-event.sqlite`.
 *
 * @module tests/handleEvent
 */
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, exceptionInfo, orderReceived, ORDER_ID } from './helpers/events.js';
import { fakeConnection } from './helpers/connection.js';
import { subscribe } from '../src/lib/live.js';
import type { EventEnvelope } from '../src/events.js';
import type { Handler } from '../src/handlers.js';

createTestDatabase('test-handle-event');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent, categoryOf } = await import('../src/handleEvent.js');
const { handlers } = await import('../src/handlers.js');

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-03: every message goes through handleEvent. */
describe('handleEvent', () => {
  it('creates the order from an order.received event', async () => {
    await handleEvent(envelope('order.received', orderReceived));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toMatchObject({
      currentStatus: 'ORDER_RECEIVED',
    });
  });

  it('US-CT-42 AC2: saves an unknown event type with a warning and keeps running', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unknown = envelope('invoice.sent', { invoice_number: 'INV-1' });

    await handleEvent(unknown);
    // Before the restore, which also forgets the calls
    expect(warn).toHaveBeenCalledWith('No handler for event type invoice.sent: saved in the event log only');
    warn.mockRestore();

    // Its prefix is no event category either
    expect(await prisma.orderEvent.findUnique({ where: { eventId: unknown.event_id } })).toMatchObject({
      eventType: 'invoice.sent',
      category: 'OTHER',
      payload: { invoice_number: 'INV-1' },
    });
    await handleEvent(envelope('order.received', orderReceived));
    expect(await prisma.trackedOrder.count()).toBe(1);
  });

  it.each<[string, EventEnvelope['producer']]>([
    ['restock.dispatched', 'HK_EXPORT'],
    ['restock.received', 'WAREHOUSE'],
    ['transport.requested', 'HK_EXPORT'],
    ['shipment.registered', 'DHL'],
  ])('US-CT-42 AC2: saves %s without a warning, because it is in the contract', async (eventType, producer) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    // The correlation_id is a restock order, so there is no order to find
    await handleEvent(envelope(eventType, {}, producer, '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12'));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    expect(await prisma.orderEvent.count({ where: { eventType } })).toBe(1);
  });

  it('US-CT-42 AC3: handles a new event type after adding only one line to the registry', async () => {
    await handleEvent(envelope('order.received', orderReceived));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const dummy = envelope('test.dummy', { order_id: ORDER_ID }, 'PRINTZ');
    const handler = jest.fn<Handler>().mockResolvedValue();

    handlers['test.dummy'] = handler;
    await handleEvent(dummy);
    delete handlers['test.dummy'];
    // Before the restore, which also forgets the calls
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    expect(handler).toHaveBeenCalledWith(dummy);
    // Saved in the event log of the order, like every other event
    expect(await prisma.orderEvent.findUnique({ where: { eventId: dummy.event_id } })).toMatchObject({
      orderId: ORDER_ID,
      eventType: 'test.dummy',
    });
  });

  it('skips a command the Control Tower sent itself, without an error', async () => {
    const command = envelope('reprint.requested', { order_id: ORDER_ID }, 'CONTROL_TOWER');

    await expect(handleEvent(command)).resolves.toBeUndefined();
    expect(await prisma.orderEvent.count()).toBe(0);
  });

  it('US-CT-41 AC3: skips a message that arrives again, without an error and without handling it twice', async () => {
    await handleEvent(envelope('order.received', orderReceived));
    const delayed = envelope('print.delayed', { order_id: ORDER_ID, print_job_id: '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09', is_reprint: false, ...exceptionInfo('MACHINE_BREAKDOWN', 'TIME') }, 'PRINTZ');
    await handleEvent(delayed);
    // The skip is logged as info (US-CT-39 AC5); silenced here, so the test output stays clean
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});

    await expect(handleEvent(delayed)).resolves.toBeUndefined();
    // Before the restore, which also forgets the calls
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Skipped duplicate event'));
    info.mockRestore();

    expect(await prisma.orderException.count()).toBe(1);
    expect(await prisma.orderEvent.count({ where: { eventId: delayed.event_id } })).toBe(1);
  });

  it('AC5: saves the event with its type, time and reporting partner', async () => {
    const event = envelope('order.received', orderReceived);

    await handleEvent(event);

    expect(
      await prisma.orderEvent.findUnique({ where: { eventId: event.event_id }, include: { partner: true } }),
    ).toMatchObject({
      orderId: ORDER_ID,
      eventType: 'order.received',
      category: 'ORDER',
      occurredAt: new Date('2026-11-26T14:03:00Z'),
      partner: { name: 'WEBSHOP' },
    });
  });

  it('AC5: saves an event that is not about a known order without an order', async () => {
    const data = {
      restock_order_id: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12',
      sku: 'MUG-WHT-330ML-001',
      quantity_ordered: 500,
      trigger_type: 'AUTOMATIC',
      requested_delivery_date: '2026-12-10T14:03:00Z',
    };
    const event = envelope('restock.ordered', data, 'WAREHOUSE', data.restock_order_id);

    await handleEvent(event);

    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({
      orderId: null,
      category: 'RESTOCK',
      payload: data,
    });
  });

  it('US-CT-30 AC4: gives the reprint command of the Control Tower its own category, its prefix', () => {
    // The command goes to the Warehouse, not to PRINTZ, so it is no PRINT event
    expect(categoryOf('reprint.requested')).toBe('REPRINT');
  });

  it('sets the last update of the order to the time of its latest event, also without a status change', async () => {
    await handleEvent(envelope('order.received', orderReceived));

    // shipment.picked_up has no handler yet, so it only goes through the event log
    await handleEvent({ ...envelope('shipment.picked_up', { leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL'), occurred_at: '2026-11-29T09:00:00Z' });

    expect((await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } }))?.lastUpdatedAt).toEqual(
      new Date('2026-11-29T09:00:00Z'),
    );
  });

  it('keeps the last update of the order when an older event arrives late', async () => {
    await handleEvent(envelope('order.received', orderReceived));
    await handleEvent({ ...envelope('shipment.picked_up', { leg: 'PRINTZ_TO_CUSTOMER' }, 'DHL'), occurred_at: '2026-11-29T09:00:00Z' });

    // Happened before the pickup, but arrives after it
    await handleEvent({ ...envelope('stock.reserved', { order_id: ORDER_ID }, 'WAREHOUSE'), occurred_at: '2026-11-27T10:00:00Z' });

    expect((await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } }))?.lastUpdatedAt).toEqual(
      new Date('2026-11-29T09:00:00Z'),
    );
  });

  it('US-CT-02: tells every open overview that orders changed', async () => {
    const overview = fakeConnection();
    subscribe(overview.res);

    await handleEvent(envelope('order.received', orderReceived));

    expect(overview.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    overview.close();
  });

  it('AC6: saves nothing for an order.received event that breaks the contract', async () => {
    await expect(handleEvent(envelope('order.received', { ...orderReceived, customer_type: 'B2X' }))).rejects.toThrow();

    expect(await prisma.trackedOrder.count()).toBe(0);
    expect(await prisma.orderEvent.count()).toBe(0);
  });

  it('AC6: saves nothing for a message without an envelope', async () => {
    await expect(handleEvent({ data: orderReceived })).rejects.toThrow();

    expect(await prisma.trackedOrder.count()).toBe(0);
    expect(await prisma.orderEvent.count()).toBe(0);
  });
});
