/**
 * Integration tests for US-CT-05: print events from PRINTZ.
 *
 * Runs against a real SQLite database in `data/test-print-events.sqlite`.
 *
 * @module tests/printEvents
 */
import { describe, it, expect, jest, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-print-events');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

/** The fields every PRINTZ event has (PrintJobBase in products/api-message-design.md). */
const printJob = { print_job_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f', order_id: ORDER_ID, is_reprint: false };

/** The test order, with its responsible partner. */
const findOrder = () =>
  prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID }, include: { responsiblePartner: true } });

beforeEach(async () => {
  await clearOrders(prisma);
  // Every test starts with an order that is sent to print
  await handleEvent(envelope('order.received', orderReceived));
  await handleEvent(envelope('print.requested', { order_id: ORDER_ID }, 'WAREHOUSE'));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-05: PRINTZ moves an order along with its print events. */
describe('print events', () => {
  it('AC1: print.started changes the status to PRINTING', async () => {
    await handleEvent(envelope('print.started', { ...printJob, expected_ready_date: '2026-11-28T12:00:00Z' }, 'PRINTZ'));

    // PRINTZ is still the one that has to act
    expect(await findOrder()).toMatchObject({ currentStatus: 'PRINTING', responsiblePartner: { name: 'PRINTZ' } });
  });

  it('AC2: print.completed is saved on the order and the status stays PRINTING', async () => {
    await handleEvent(envelope('print.started', { ...printJob, expected_ready_date: '2026-11-28T12:00:00Z' }, 'PRINTZ'));
    const completed = envelope('print.completed', { ...printJob, quantity_printed: 25 }, 'PRINTZ');

    await handleEvent(completed);

    expect((await findOrder())?.currentStatus).toBe('PRINTING');
    expect(await prisma.orderEvent.findUnique({ where: { eventId: completed.event_id } })).toMatchObject({
      orderId: ORDER_ID,
    });
  });

  it('AC3: print.ready_to_ship changes the status to READY_TO_SHIP and the partner to DHL', async () => {
    const parcel = { weight_kg: 4.2, volume_cm3: 12000 };

    await handleEvent(envelope('print.ready_to_ship', { ...printJob, parcel, ready_at: '2026-11-28T12:00:00Z' }, 'PRINTZ'));

    expect(await findOrder()).toMatchObject({ currentStatus: 'READY_TO_SHIP', responsiblePartner: { name: 'DHL' } });
  });

  it.each([
    ['print.started', { expected_ready_date: '2026-11-28T12:00:00Z' }],
    ['print.completed', { quantity_printed: 25 }],
    ['print.ready_to_ship', { parcel: { weight_kg: 4.2, volume_cm3: 12000 }, ready_at: '2026-11-28T12:00:00Z' }],
  ])('AC4: %s for an unknown order creates no order and logs a warning', async (eventType, fields) => {
    // mockImplementation keeps the warning out of the test output
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    const event = envelope(eventType, { ...printJob, order_id: unknownOrderId, ...fields }, 'PRINTZ', unknownOrderId);

    await handleEvent(event);

    // Only the order from beforeEach, and it did not change
    expect(await prisma.trackedOrder.count()).toBe(1);
    expect((await findOrder())?.currentStatus).toBe('SENT_TO_PRINT');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(unknownOrderId));
    // Still in the event log, without an order
    expect(await prisma.orderEvent.findUnique({ where: { eventId: event.event_id } })).toMatchObject({ orderId: null });
    warn.mockRestore();
  });
});
