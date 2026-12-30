/**
 * Tests for {@link TransportRequestConsumer} (US-DHL-01 AC1-AC4, US-DHL-02 AC1-AC3,
 * US-DHL-03, US-DHL-13 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the
 * shipment really ends up in the DHL database.
 *
 * @module tests/consumers/TransportRequestConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient, ReferenceType, TransportLeg } from '../../src/generated/prisma/client.js';
import { TransportRequestConsumer } from '../../src/consumers/TransportRequestConsumer.js';
import { consume } from '../../src/messaging/consume.js';
import { ShipmentRegisteredEvent, type TransportRequestedEvent } from '../../src/messaging/schemas.js';
import { TRACKING_NUMBER_PATTERN } from '../../src/shipments/trackingNumber.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';

const WAREHOUSE = { street: 'Industrieweg 1', postal_code: '4331 AA', city: 'Middelburg', country: 'NL' };
const PRINTZ = { street: 'Printstraat 5', postal_code: '4331 BB', city: 'Middelburg', country: 'NL' };
const CUSTOMER = { street: 'Hoofdstraat 10', postal_code: '3511 CD', city: 'Utrecht', country: 'NL' };
const HONG_KONG = { street: '12 Nathan Road', postal_code: '999077', city: 'Hong Kong', country: 'HK' };

/** Friday 11 December 2026, 14:00 UTC. */
const PICKUP = '2026-12-11T14:00:00.000Z';

let prisma: PrismaClient;
let consumer: TransportRequestConsumer;

/** A transport.requested for one leg, as the sending service publishes it. */
function transportRequested(
  leg: TransportLeg,
  referenceType: ReferenceType,
  origin: typeof WAREHOUSE,
  destination: typeof WAREHOUSE,
): TransportRequestedEvent {
  const referenceId = randomUUID();
  return {
    event_id: randomUUID(),
    event_type: 'transport.requested',
    event_version: 1,
    occurred_at: PICKUP,
    producer: 'WAREHOUSE',
    correlation_id: referenceId,
    data: {
      request_id: randomUUID(),
      leg,
      reference_type: referenceType,
      reference_id: referenceId,
      origin,
      destination,
      parcel: { weight_kg: 2.5, volume_cm3: 12000 },
      is_priority: false,
      requested_pickup_date: PICKUP,
    },
  };
}

/** Handles a request that must be valid, so the test gets the saved shipment. */
async function register(request: TransportRequestedEvent, by = consumer) {
  const shipment = await by.handle(request);
  if (!shipment) throw new Error('The transport request was rejected');
  return shipment;
}

beforeAll(async () => {
  createTestDatabase('test-transport-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new TransportRequestConsumer(prisma);
});

/** The `shipment.registered` events in the outbox, parsed. */
async function outboxEvents() {
  const rows = await prisma.outboxEvent.findMany({ orderBy: { createdAt: 'asc' } });
  return rows.map((row) => ({ ...row, event: JSON.parse(row.payload) as ShipmentRegisteredEvent }));
}

/** The one event in the outbox; fails when there is not exactly one. */
async function onlyOutboxEvent() {
  const events = await outboxEvents();
  expect(events).toHaveLength(1);
  return events[0]!.event;
}

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.shipmentEvent.deleteMany();
  await prisma.shipment.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('TransportRequestConsumer', () => {
  it('saves a shipment from the warehouse to PRINTZ as REGISTERED, linked to the order (US-DHL-01 AC1)', async () => {
    const request = transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ);

    await register(request);

    const shipment = await prisma.shipment.findFirstOrThrow({ where: { referenceId: request.data.reference_id } });
    expect(shipment).toMatchObject({
      leg: 'WAREHOUSE_TO_PRINTZ',
      referenceType: 'ORDER',
      requestId: request.data.request_id,
      status: 'REGISTERED',
      isRedelivery: false,
      originAddress: 'Industrieweg 1, 4331 AA Middelburg',
      destinationAddress: 'Printstraat 5, 4331 BB Middelburg',
      expectedDeliveryDate: new Date(PICKUP),
    });
    expect(shipment.weightKg.toNumber()).toBe(2.5);
    expect(shipment.volumeCm3.toNumber()).toBe(12000);
  });

  it('saves a shipment from PRINTZ to the customer with the customer address (US-DHL-01 AC2)', async () => {
    const request = transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER);

    await register(request);

    const shipment = await prisma.shipment.findFirstOrThrow({ where: { referenceId: request.data.reference_id } });
    expect(shipment).toMatchObject({
      leg: 'PRINTZ_TO_CUSTOMER',
      status: 'REGISTERED',
      destinationAddress: 'Hoofdstraat 10, 3511 CD Utrecht',
      destinationCountry: 'NL',
      // Picked up on Friday: the next working day is Monday
      expectedDeliveryDate: new Date('2026-12-14T14:00:00.000Z'),
    });
  });

  it('saves a shipment from Hong Kong to the warehouse, linked to the restock order (US-DHL-01 AC3)', async () => {
    const request = transportRequested('SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', HONG_KONG, WAREHOUSE);

    await register(request);

    const shipment = await prisma.shipment.findFirstOrThrow({ where: { referenceId: request.data.reference_id } });
    expect(shipment).toMatchObject({
      leg: 'SUPPLIER_TO_WAREHOUSE',
      referenceType: 'RESTOCK_ORDER',
      status: 'REGISTERED',
      originCountry: 'HK',
      expectedDeliveryDate: new Date('2026-12-25T14:00:00.000Z'),
    });
  });

  it('keeps the correlation_id of the request, so later shipment events can carry it', async () => {
    const request = transportRequested('CUSTOMER_TO_WAREHOUSE', 'RETURN', CUSTOMER, WAREHOUSE);
    // For a return, the correlation_id is the order the return belongs to, not the return_id
    const orderId = randomUUID();
    request.data.order_id = orderId;
    request.correlation_id = orderId;

    const shipment = await register(request);

    expect(shipment.correlationId).toBe(orderId);
    expect(shipment.referenceId).toBe(request.data.reference_id);
  });

  it('starts the history of the shipment with a REGISTERED event', async () => {
    const shipment = await register(transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ));

    const events = await prisma.shipmentEvent.findMany({ where: { shipmentId: shipment.shipmentId } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: 'REGISTERED', exceptionType: null, reason: null });
  });

  it('gives every shipment its own tracking number (US-DHL-02 AC1)', async () => {
    const shipments = await Promise.all(
      Array.from({ length: 20 }, () => register(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER))),
    );

    const numbers = shipments.map((shipment) => shipment.trackingNumber);
    numbers.forEach((number) => expect(number).toMatch(TRACKING_NUMBER_PATTERN));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('links the tracking number to the order or restock order it was requested for (US-DHL-02 AC2)', async () => {
    const order = transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER);
    const restock = transportRequested('SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', HONG_KONG, WAREHOUSE);
    const forOrder = await register(order);
    const forRestock = await register(restock);

    const found = await prisma.shipment.findMany({
      where: { trackingNumber: { in: [forOrder.trackingNumber, forRestock.trackingNumber] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(found.map(({ referenceType, referenceId }) => ({ referenceType, referenceId }))).toEqual([
      { referenceType: 'ORDER', referenceId: order.data.reference_id },
      { referenceType: 'RESTOCK_ORDER', referenceId: restock.data.reference_id },
    ]);
  });

  it('tries a new tracking number when the generated one is already taken', async () => {
    const numbers = ['DHL-AAAAAAAAAA', 'DHL-AAAAAAAAAA', 'DHL-BBBBBBBBBB'];
    const predictable = new TransportRequestConsumer(prisma, () => numbers.shift()!);

    await predictable.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER));
    const second = await register(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER), predictable);

    expect(second.trackingNumber).toBe('DHL-BBBBBBBBBB');
    expect(await prisma.shipment.count()).toBe(2);
    // The failed attempt was rolled back as a whole, so no event for a shipment that does not exist
    expect((await outboxEvents()).map(({ event }) => event.data.tracking_number)).toEqual(['DHL-AAAAAAAAAA', 'DHL-BBBBBBBBBB']);
  });

  it('gives up after three taken tracking numbers, so the message is retried later', async () => {
    const taken = new TransportRequestConsumer(prisma, () => 'DHL-CCCCCCCCCC');
    await taken.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER));

    await expect(taken.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER))).rejects.toMatchObject({
      code: 'P2002',
    });
    expect(await prisma.shipment.count()).toBe(1);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });
});

describe('TransportRequestConsumer shipment.registered', () => {
  it('puts exactly one shipment.registered in the outbox, with the tracking number and the order (US-DHL-02 AC3, US-DHL-13 AC1)', async () => {
    const request = transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER);

    const shipment = await register(request);

    const events = await outboxEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: 'shipment.registered', correlationId: request.correlation_id, publishedAt: null });
    expect(events[0]!.event).toMatchObject({
      event_type: 'shipment.registered',
      producer: 'DHL',
      correlation_id: request.correlation_id,
      causation_id: request.event_id,
      data: {
        shipment_id: shipment.shipmentId,
        tracking_number: shipment.trackingNumber,
        request_id: request.data.request_id,
        leg: 'PRINTZ_TO_CUSTOMER',
        reference_type: 'ORDER',
        reference_id: request.data.reference_id,
        is_redelivery: false,
        expected_delivery_date: '2026-12-14T14:00:00.000Z',
        van_type: 'SMALL_VAN',
        van_count: 1,
      },
    });
  });

  it('links the event of a restock shipment to the restock order (US-DHL-02 AC3)', async () => {
    const request = transportRequested('SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', HONG_KONG, WAREHOUSE);

    await register(request);

    const event = await onlyOutboxEvent();
    expect(event.data).toMatchObject({ reference_type: 'RESTOCK_ORDER', reference_id: request.data.reference_id });
  });

  it('puts a valid event in the outbox, so the relay will publish it', async () => {
    await register(transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ));

    const event = await onlyOutboxEvent();
    expect(ShipmentRegisteredEvent.safeParse(event).success).toBe(true);
  });

  it('sends the van estimate from the van capacity table (US-DHL-03)', async () => {
    const heavy = transportRequested('SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', HONG_KONG, WAREHOUSE);
    heavy.data.parcel = { weight_kg: 4000, volume_cm3: 12000 };

    await register(heavy);

    const event = await onlyOutboxEvent();
    expect(event.data).toMatchObject({ van_type: 'LARGE_VAN', van_count: 3 });
  });
});

describe('TransportRequestConsumer with an invalid request (US-DHL-01 AC4)', () => {
  /** A valid request with one field of its parcel removed. */
  function withoutParcelField(field: 'weight_kg' | 'volume_cm3') {
    const request = transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ);
    const parcel: Record<string, unknown> = { ...request.data.parcel };
    delete parcel[field];
    return { ...request, data: { ...request.data, parcel } };
  }

  it.each(['weight_kg', 'volume_cm3'] as const)('saves no shipment for a request without %s and logs the error', async (field) => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const request = withoutParcelField(field);

    const result = await consumer.handle(request);

    expect(result).toBeNull();
    expect(await prisma.shipment.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
    expect(error).toHaveBeenCalledTimes(1);
    const logged = String(error.mock.calls[0][0]);
    expect(logged).toContain(`request_id ${request.data.request_id}`);
    expect(logged).toContain(field);
  });

  it('saves no shipment for an unknown leg and logs the error', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const request = transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ);

    const result = await consumer.handle({ ...request, data: { ...request.data, leg: 'WAREHOUSE_TO_MOON' } });

    expect(result).toBeNull();
    expect(await prisma.shipment.count()).toBe(0);
    expect(String(error.mock.calls[0][0])).toContain('leg');
  });

  it('logs "unknown" for the IDs of a message that is not a transport request at all', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(await consumer.handle('hello')).toBeNull();
    expect(String(error.mock.calls[0][0])).toContain('request_id unknown, event_id unknown');
  });
});

describe('TransportRequestConsumer on the queue', () => {
  it('acks a transport request only after the shipment is saved', async () => {
    const fake = fakeChannel();
    await consume(fake.connection, 'dhl.transport-requests', async (body) => {
      await consumer.handle(body);
    });
    const request = transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ);
    const msg = message(JSON.stringify(request));

    await fake.deliver(msg);

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(await prisma.shipment.count({ where: { referenceId: request.data.reference_id } })).toBe(1);
  });

  it('removes an invalid transport request from the queue without saving it, so it never loops', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const fake = fakeChannel();
    await consume(fake.connection, 'dhl.transport-requests', async (body) => {
      await consumer.handle(body);
    });
    const request = transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ);
    const msg = message(JSON.stringify({ ...request, data: { ...request.data, parcel: { volume_cm3: 12000 } } }));

    await fake.deliver(msg);

    // Acked, not requeued: an invalid message would fail the same way every time
    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(fake.channel.nack).not.toHaveBeenCalled();
    expect(await prisma.shipment.count()).toBe(0);
  });
});
