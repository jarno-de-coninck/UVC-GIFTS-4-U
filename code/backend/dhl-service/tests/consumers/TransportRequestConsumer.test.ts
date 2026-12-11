/**
 * Tests for {@link TransportRequestConsumer} (US-DHL-01 AC1-AC3, US-DHL-02 AC1 + AC2).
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
import type { TransportRequestedEvent } from '../../src/messaging/messages.js';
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

beforeAll(async () => {
  createTestDatabase('test-transport-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new TransportRequestConsumer(prisma);
});

beforeEach(async () => {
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

    await consumer.handle(request);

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

    await consumer.handle(request);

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

    await consumer.handle(request);

    const shipment = await prisma.shipment.findFirstOrThrow({ where: { referenceId: request.data.reference_id } });
    expect(shipment).toMatchObject({
      leg: 'SUPPLIER_TO_WAREHOUSE',
      referenceType: 'RESTOCK_ORDER',
      status: 'REGISTERED',
      originCountry: 'HK',
      expectedDeliveryDate: new Date('2026-12-25T14:00:00.000Z'),
    });
  });

  it('starts the history of the shipment with a REGISTERED event', async () => {
    const shipment = await consumer.handle(transportRequested('WAREHOUSE_TO_PRINTZ', 'ORDER', WAREHOUSE, PRINTZ));

    const events = await prisma.shipmentEvent.findMany({ where: { shipmentId: shipment.shipmentId } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: 'REGISTERED', exceptionType: null, reason: null });
  });

  it('gives every shipment its own tracking number (US-DHL-02 AC1)', async () => {
    const shipments = await Promise.all(
      Array.from({ length: 20 }, () => consumer.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER))),
    );

    const numbers = shipments.map((shipment) => shipment.trackingNumber);
    numbers.forEach((number) => expect(number).toMatch(TRACKING_NUMBER_PATTERN));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('links the tracking number to the order or restock order it was requested for (US-DHL-02 AC2)', async () => {
    const order = transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER);
    const restock = transportRequested('SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', HONG_KONG, WAREHOUSE);
    const forOrder = await consumer.handle(order);
    const forRestock = await consumer.handle(restock);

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
    const second = await predictable.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER));

    expect(second.trackingNumber).toBe('DHL-BBBBBBBBBB');
    expect(await prisma.shipment.count()).toBe(2);
  });

  it('gives up after three taken tracking numbers, so the message is retried later', async () => {
    const taken = new TransportRequestConsumer(prisma, () => 'DHL-CCCCCCCCCC');
    await taken.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER));

    await expect(taken.handle(transportRequested('PRINTZ_TO_CUSTOMER', 'ORDER', PRINTZ, CUSTOMER))).rejects.toMatchObject({
      code: 'P2002',
    });
    expect(await prisma.shipment.count()).toBe(1);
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
});
