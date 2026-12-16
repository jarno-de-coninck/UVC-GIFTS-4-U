/**
 * Integration tests for US-CT-39: an event that arrives again is ignored.
 *
 * Runs against a real SQLite database in `data/test-duplicates.sqlite`; the mailer is a fake, so no SMTP server is needed.
 *
 * @module tests/duplicates
 */
import { jest, describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from './helpers/events.js';

/** Fake mailer: records every email instead of sending it. */
const sendEmail = jest.fn<(to: string, subject: string, text: string) => Promise<void>>();
jest.unstable_mockModule('../src/lib/mailer.js', () => ({ sendEmail }));

createTestDatabase('test-duplicates');

// Imported after the mock and the test database, because they are used when these modules load
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

beforeEach(async () => {
  sendEmail.mockReset().mockResolvedValue();
  await clearOrders(prisma);
  // The order of the helpers is a B2B order
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-39: an event with an event_id that was already processed changes nothing. */
describe('an event that arrives again', () => {
  it('AC2: leaves the status and the event history of the order unchanged', async () => {
    const started = envelope('print.started', { order_id: ORDER_ID }, 'PRINTZ');
    await handleEvent(started);
    await handleEvent(envelope('print.ready_to_ship', { order_id: ORDER_ID }, 'PRINTZ'));
    const before = await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } });

    await handleEvent(started);

    // Not back to printing, and the last update stays the same
    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toEqual(before);
    // order.received, print.started and print.ready_to_ship: print.started only once
    expect(await prisma.orderEvent.count({ where: { orderId: ORDER_ID } })).toBe(3);
  });
});
