/**
 * Integration tests for the /actions routes: request in, action and command saved.
 *
 * Runs against a real SQLite database in `data/test-actions-api.sqlite`.
 *
 * @module tests/routes/actions
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { envelope, orderReceived, ORDER_ID } from '../helpers/events.js';

createTestDatabase('test-actions-api');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { handleEvent } = await import('../../src/handleEvent.js');
const { app } = await import('../../src/app.js');

/** The first item of the test order: a white T-shirt. */
const ORDER_ITEM_ID = orderReceived.items[0].order_item_id;

/** A valid reprint request for the first item of the test order. */
const reprint = { action_type: 'REPRINT', order_id: ORDER_ID, order_item_id: ORDER_ITEM_ID, quantity: 1, reason: 'Print is blurry' };

/** A valid extra restock request for the mug, the SKU with a stock level below. */
const extraRestock = { action_type: 'EXTRA_RESTOCK', sku: 'MUG-WHT-330ML-001', quantity: 300, reason: 'Christmas peak' };

beforeEach(async () => {
  await clearOrders(prisma);
  await handleEvent(envelope('order.received', orderReceived));
  // An extra restock is only for an SKU the Control Tower has a stock level for
  await prisma.stockSnapshot.deleteMany();
  await prisma.stockSnapshot.create({
    data: { sku: 'MUG-WHT-330ML-001', productName: 'Mug', currentStock: 40, reorderPoint: 100, lastUpdatedAt: new Date() },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** The events of this type in the history of the orders, with the partner that reported them. */
const historyOf = (eventType: string) => prisma.orderEvent.findMany({ where: { eventType }, include: { partner: true } });

/** The history event the Control Tower saves for the command it sent: same id, time and data as the command. */
const historyEventFor = (command: { eventId: string; createdAt: Date; payload: unknown }, category: string) =>
  expect.objectContaining({
    eventId: command.eventId,
    orderId: ORDER_ID,
    category,
    payload: command.payload,
    occurredAt: command.createdAt,
    partner: expect.objectContaining({ name: 'CONTROL_TOWER' }),
  });

/** Tests for US-CT-30: the employee starts an action at a partner. */
describe('POST /actions', () => {
  it('AC1: saves a reprint for the Warehouse and answers 202 with the action', async () => {
    const res = await request(app).post('/actions').send(reprint);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      action_id: expect.any(String),
      order_id: ORDER_ID,
      partner: 'WAREHOUSE',
      action_type: 'REPRINT',
      status: 'REQUESTED',
      notes: 'Print is blurry',
      triggered_at: expect.any(String),
    });
  });

  it('AC1: saves a reprint.requested command with the order, the item and its SKU', async () => {
    const res = await request(app).post('/actions').send(reprint);

    // The command as products/api-message-design.md describes it, waiting to be sent
    expect(await prisma.outboxEvent.findMany()).toEqual([
      expect.objectContaining({
        eventType: 'reprint.requested',
        correlationId: ORDER_ID,
        publishedAt: null,
        payload: {
          action_id: res.body.action_id,
          order_id: ORDER_ID,
          order_item_id: ORDER_ITEM_ID,
          sku: 'TSH-WHT-M-001',
          quantity: 1,
          reason: 'Print is blurry',
        },
      }),
    ]);
  });

  it('AC4: adds the reprint to the history of the order, at the time it was sent, by the Control Tower', async () => {
    await request(app).post('/actions').send(reprint);

    const [command] = await prisma.outboxEvent.findMany();
    expect(await historyOf('reprint.requested')).toEqual([historyEventFor(command, 'REPRINT')]);
  });

  it('AC4: adds nothing to the history of the order when the reprint is refused', async () => {
    await request(app).post('/actions').send({ ...reprint, quantity: 3 });

    expect(await historyOf('reprint.requested')).toEqual([]);
  });

  it('answers 400 VALIDATION_FAILED and saves nothing when a field the reprint needs is missing', async () => {
    const res = await request(app).post('/actions').send({ ...reprint, order_item_id: undefined });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringContaining('order_item_id') });
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 400 VALIDATION_FAILED for an action type that does not exist', async () => {
    const res = await request(app).post('/actions').send({ ...reprint, action_type: 'REFUND' });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringContaining('action_type') });
  });

  it('answers 400 VALIDATION_FAILED and saves nothing for more than the customer ordered', async () => {
    // The white T-shirt was ordered twice
    const res = await request(app).post('/actions').send({ ...reprint, quantity: 3 });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringContaining('ordered 2') });
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 404 NOT_FOUND and saves nothing for an item that is not in the order', async () => {
    const res = await request(app)
      .post('/actions')
      .send({ ...reprint, order_item_id: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

/** Tests for US-CT-30 AC3: an extra restock for one SKU. */
describe('POST /actions with EXTRA_RESTOCK', () => {
  it('AC3: saves an extra restock for the Warehouse, without an order, and answers 202 with the action', async () => {
    const res = await request(app).post('/actions').send(extraRestock);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      action_id: expect.any(String),
      order_id: null,
      partner: 'WAREHOUSE',
      action_type: 'EXTRA_RESTOCK',
      status: 'REQUESTED',
      notes: 'Christmas peak',
      triggered_at: expect.any(String),
    });
  });

  it('AC3: saves a restock.extra.requested command with the SKU and quantity', async () => {
    const res = await request(app).post('/actions').send(extraRestock);

    // The command as products/api-message-design.md describes it, about the action because there is no order
    expect(await prisma.outboxEvent.findMany()).toEqual([
      expect.objectContaining({
        eventType: 'restock.extra.requested',
        correlationId: res.body.action_id,
        publishedAt: null,
        payload: { action_id: res.body.action_id, sku: 'MUG-WHT-330ML-001', quantity: 300, reason: 'Christmas peak' },
      }),
    ]);
  });

  it('AC4: adds nothing to an order history, because an extra restock is not about an order', async () => {
    await request(app).post('/actions').send(extraRestock);

    expect(await historyOf('restock.extra.requested')).toEqual([]);
  });

  it('answers 400 VALIDATION_FAILED and saves nothing without a quantity', async () => {
    const res = await request(app).post('/actions').send({ ...extraRestock, quantity: undefined });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_FAILED', message: expect.stringContaining('quantity') });
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 404 NOT_FOUND and saves nothing for an SKU without a stock level', async () => {
    const res = await request(app).post('/actions').send({ ...extraRestock, sku: 'CAP-RED-OS-001' });

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: expect.stringContaining('CAP-RED-OS-001') });
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

/** Tests for US-CT-30 AC2: a re-delivery of the parcel to the customer. */
describe('POST /actions with REDELIVERY', () => {
  const redelivery = { action_type: 'REDELIVERY', order_id: ORDER_ID, reason: 'Customer was not home' };

  /** Sends a DHL shipment event about the test order, as products/api-message-design.md describes it (ShipmentBase). */
  const shipment = (eventType: string, leg: string, trackingNumber: string, occurredAt: string) =>
    handleEvent({
      ...envelope(
        eventType,
        {
          shipment_id: randomUUID(),
          tracking_number: trackingNumber,
          request_id: randomUUID(),
          leg,
          reference_type: 'ORDER',
          reference_id: ORDER_ID,
        },
        'DHL',
      ),
      occurred_at: occurredAt,
    });

  it('AC2: saves a re-delivery for DHL and answers 202 with the action', async () => {
    await shipment('shipment.in_transit', 'PRINTZ_TO_CUSTOMER', 'JD014600006281230704', '2026-11-30T09:00:00Z');

    const res = await request(app).post('/actions').send(redelivery);

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ order_id: ORDER_ID, partner: 'DHL', action_type: 'REDELIVERY', notes: 'Customer was not home' });
  });

  it('AC2: saves a shipment.redelivery.requested command with the tracking number of the newest parcel to the customer', async () => {
    await shipment('shipment.in_transit', 'PRINTZ_TO_CUSTOMER', 'JD-FIRST-PARCEL', '2026-11-30T09:00:00Z');
    await shipment('shipment.in_transit', 'PRINTZ_TO_CUSTOMER', 'JD-NEWEST-PARCEL', '2026-12-01T09:00:00Z');
    // Newer, but the blanks on their way to PRINTZ: not the parcel the customer is waiting for
    await shipment('shipment.picked_up', 'WAREHOUSE_TO_PRINTZ', 'JD-BLANKS', '2026-12-02T09:00:00Z');

    const res = await request(app).post('/actions').send(redelivery);

    expect(await prisma.outboxEvent.findMany()).toEqual([
      expect.objectContaining({
        eventType: 'shipment.redelivery.requested',
        correlationId: ORDER_ID,
        payload: {
          action_id: res.body.action_id,
          order_id: ORDER_ID,
          tracking_number: 'JD-NEWEST-PARCEL',
          reason: 'Customer was not home',
        },
      }),
    ]);
  });

  it('AC2: passes a new address on to DHL', async () => {
    await shipment('shipment.in_transit', 'PRINTZ_TO_CUSTOMER', 'JD014600006281230704', '2026-11-30T09:00:00Z');
    const newAddress = { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' };

    await request(app).post('/actions').send({ ...redelivery, new_address: newAddress });

    const [command] = await prisma.outboxEvent.findMany();
    expect(command.payload).toMatchObject({ new_address: newAddress });
  });

  it('AC4: adds the re-delivery to the history of the order, at the time it was sent, by the Control Tower', async () => {
    await shipment('shipment.in_transit', 'PRINTZ_TO_CUSTOMER', 'JD014600006281230704', '2026-11-30T09:00:00Z');

    await request(app).post('/actions').send(redelivery);

    const [command] = await prisma.outboxEvent.findMany();
    expect(await historyOf('shipment.redelivery.requested')).toEqual([historyEventFor(command, 'SHIPMENT')]);
  });

  it('answers 409 CONFLICT and saves nothing when there is no parcel to the customer yet', async () => {
    await shipment('shipment.picked_up', 'WAREHOUSE_TO_PRINTZ', 'JD-BLANKS', '2026-11-27T09:00:00Z');

    const res = await request(app).post('/actions').send(redelivery);

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: 'CONFLICT', message: expect.stringContaining('not on its way to the customer') });
    expect(await prisma.partnerAction.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('answers 409 CONFLICT for an order that is already delivered', async () => {
    await shipment('shipment.delivered', 'PRINTZ_TO_CUSTOMER', 'JD014600006281230704', '2026-12-01T09:00:00Z');

    const res = await request(app).post('/actions').send(redelivery);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('not on its way to the customer');
  });

  it('answers 400 VALIDATION_FAILED for a new address without a city', async () => {
    const newAddress = { street: 'Edisonweg 4', postal_code: '4382 NW', country: 'NL' };

    const res = await request(app).post('/actions').send({ ...redelivery, new_address: newAddress });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('new_address.city');
  });

  it('answers 404 NOT_FOUND for an unknown order', async () => {
    const res = await request(app).post('/actions').send({ ...redelivery, order_id: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12' });

    expect(res.status).toBe(404);
  });
});
