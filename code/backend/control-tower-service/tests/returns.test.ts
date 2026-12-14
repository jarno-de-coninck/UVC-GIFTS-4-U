/**
 * Integration tests for Epic D: return events.
 *
 * Runs against a real SQLite database in `data/test-returns.sqlite`.
 *
 * @module tests/returns
 */
import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase, clearOrders } from './helpers/testDatabase.js';
import { envelope, orderReceived, OCCURRED_AT, ORDER_ID } from './helpers/events.js';

createTestDatabase('test-returns');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../src/lib/prisma.js');
const { handleEvent } = await import('../src/handleEvent.js');

const RETURN_ID = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

/** The data of a return.requested event as described in products/api-message-design.md, for one product of the test order. */
const returnRequested = {
  return_id: RETURN_ID,
  order_id: ORDER_ID,
  order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e',
  sku: 'TSH-BLK-L-001',
  quantity: 1,
  reason: 'WRONG_PRINT',
};

/** The data of a return.resolved event as described in products/api-message-design.md: the webshop assessed the return above. */
const returnResolved = {
  return_id: RETURN_ID,
  order_id: ORDER_ID,
  order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e',
  resolution: 'REPRINT',
  requires_physical_return: false,
};

/** The data of a return.received event as described in products/api-message-design.md: the returned product is back at the Warehouse. */
const returnReceived = {
  return_id: RETURN_ID,
  order_id: ORDER_ID,
  sku: 'TSH-BLK-L-001',
  quantity: 1,
  restocked: false,
};

/** The saved return of the test order. */
const savedReturn = () => prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } });

beforeEach(async () => {
  await clearOrders(prisma);
  await handleEvent(envelope('order.received', orderReceived));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-11: every return event is saved on the return of its order. */
describe('US-CT-11 register return events', () => {
  it('AC1: return.requested saves the return on the order with step REQUESTED and the reason', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await prisma.orderReturn.findMany()).toEqual([
      {
        returnId: RETURN_ID,
        orderId: ORDER_ID,
        step: 'REQUESTED',
        reason: 'WRONG_PRINT',
        // No outcome yet: the webshop hasn't assessed the return
        outcome: null,
        requestedAt: new Date(OCCURRED_AT),
      },
    ]);
  });

  it('AC1: return.requested keeps the happy flow status of the order', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await prisma.trackedOrder.findUnique({ where: { orderId: ORDER_ID } })).toMatchObject({
      currentStatus: 'ORDER_RECEIVED',
    });
  });

  it('a return.requested that arrives again changes nothing', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));
    // A later AC moves the step forward; a repeated request must not move it back
    await prisma.orderReturn.update({ where: { returnId: RETURN_ID }, data: { step: 'ASSESSED' } });

    await handleEvent(envelope('return.requested', { ...returnRequested, reason: 'DAMAGED' }, 'WEBSHOP'));

    expect(await prisma.orderReturn.findMany()).toEqual([
      expect.objectContaining({ returnId: RETURN_ID, step: 'ASSESSED', reason: 'WRONG_PRINT' }),
    ]);
  });

  it('AC2: return.resolved changes the step of the return to ASSESSED', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'ASSESSED', reason: 'WRONG_PRINT' });
  });

  it('a late return.resolved does not move a received return back', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));
    await handleEvent(envelope('return.received', returnReceived, 'WAREHOUSE'));

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'RECEIVED' });
  });

  it('AC2: a return.resolved handled before its return.requested still ends with step ASSESSED', async () => {
    // The first event finds no return yet and warns
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'ASSESSED', reason: 'WRONG_PRINT' });
    warn.mockRestore();
  });

  it('a return.resolved about another order does not change this return', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const otherOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(envelope('return.resolved', { ...returnResolved, order_id: otherOrderId }, 'WEBSHOP', otherOrderId));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'REQUESTED' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(otherOrderId));
    warn.mockRestore();
  });

  it('a return.resolved for an unknown return saves nothing, logs a warning and still logs the event', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));

    expect(await prisma.orderReturn.count()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(RETURN_ID));
    expect(await prisma.orderEvent.count({ where: { eventType: 'return.resolved' } })).toBe(1);
    warn.mockRestore();
  });

  it('AC3: return.received changes the step of an assessed return to RECEIVED', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));
    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));

    await handleEvent(envelope('return.received', returnReceived, 'WAREHOUSE'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'RECEIVED', reason: 'WRONG_PRINT' });
  });

  it('AC3: return.received also moves a return that is not assessed yet to RECEIVED', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    // The product can be back at the Warehouse before the webshop assessed the return
    await handleEvent(envelope('return.received', returnReceived, 'WAREHOUSE'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'RECEIVED' });
  });

  it('AC3: a return.received handled before its return.requested still ends with step RECEIVED', async () => {
    // The first events find no return yet and warn
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));
    await handleEvent(envelope('return.received', returnReceived, 'WAREHOUSE'));
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'RECEIVED', reason: 'WRONG_PRINT' });
    warn.mockRestore();
  });

  it('a return.received about another order does not change this return', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const otherOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(envelope('return.received', { ...returnReceived, order_id: otherOrderId }, 'WAREHOUSE', otherOrderId));

    expect(await prisma.orderReturn.findUnique({ where: { returnId: RETURN_ID } })).toMatchObject({ step: 'REQUESTED' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(otherOrderId));
    warn.mockRestore();
  });

  it('a return for an unknown order saves no return, logs a warning and still logs the event', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unknownOrderId = '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12';

    await handleEvent(envelope('return.requested', { ...returnRequested, order_id: unknownOrderId }, 'WEBSHOP', unknownOrderId));

    expect(await prisma.orderReturn.count()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(unknownOrderId));
    expect(await prisma.orderEvent.count({ where: { eventType: 'return.requested' } })).toBe(1);
    warn.mockRestore();
  });

  it.each([
    ['AC5', 'REPRINT'],
    ['AC6', 'REPLACEMENT'],
    ['AC7', 'REFUND'],
    ['the contract also allows', 'REJECTED'],
  ])('%s: return.resolved with resolution %s saves it as the outcome of the return', async (_, resolution) => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(envelope('return.resolved', { ...returnResolved, resolution }, 'WEBSHOP'));

    expect(await savedReturn()).toMatchObject({ outcome: resolution });
  });

  it('AC4: accepts an agreed outcome without a received return, as the product does not always come back', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(envelope('return.resolved', { ...returnResolved, resolution: 'REFUND', requires_physical_return: false }, 'WEBSHOP'));

    expect(await savedReturn()).toMatchObject({ step: 'ASSESSED', outcome: 'REFUND' });
  });

  it('a late return.resolved still saves the outcome of a received return, without moving it back', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));
    await handleEvent(envelope('return.received', returnReceived, 'WAREHOUSE'));

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));

    expect(await savedReturn()).toMatchObject({ step: 'RECEIVED', outcome: 'REPRINT' });
  });

  it('a return.resolved handled before its return.requested still gives the return its outcome', async () => {
    // The first event finds no return yet and warns
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(envelope('return.resolved', returnResolved, 'WEBSHOP'));
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await savedReturn()).toMatchObject({ step: 'ASSESSED', outcome: 'REPRINT' });
    warn.mockRestore();
  });

  /** The webshop first rejects the return (at OCCURRED_AT), then agrees a refund a day later. */
  const rejected = envelope('return.resolved', { ...returnResolved, resolution: 'REJECTED' }, 'WEBSHOP');
  const refundLater = { ...envelope('return.resolved', { ...returnResolved, resolution: 'REFUND' }, 'WEBSHOP'), occurred_at: '2026-11-27T14:03:00Z' };

  it('a late, older decision of the webshop does not overwrite its newer one', async () => {
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    await handleEvent(refundLater);
    await handleEvent(rejected);

    expect(await savedReturn()).toMatchObject({ outcome: 'REFUND' });
  });

  it('a return.requested handled after two decisions takes the newest one from the event log', async () => {
    // The decisions find no return yet and warn
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await handleEvent(rejected);
    await handleEvent(refundLater);
    await handleEvent(envelope('return.requested', returnRequested, 'WEBSHOP'));

    expect(await savedReturn()).toMatchObject({ outcome: 'REFUND' });
    warn.mockRestore();
  });
});
