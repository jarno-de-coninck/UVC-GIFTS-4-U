/**
 * Tests for {@link advanceShipment} and {@link statusEvent} (US-DHL-04, US-DHL-13 AC1).
 *
 * The happy flow and the 409 are tested through the API in
 * tests/routes/shipments.test.ts; this file covers what the API cannot show.
 *
 * @module tests/shipments/advanceShipment
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient, Shipment } from '../../src/generated/prisma/client.js';
import { DhlEvent } from '../../src/messaging/schemas.js';
import { advanceShipment, statusEvent } from '../../src/shipments/advanceShipment.js';

const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';
const RETURN_ID = 'c4e5f6a7-b8c9-4dae-8f01-23456789abcd';

let prisma: PrismaClient;

/** Saves a registered return from the customer to the warehouse. */
const addReturn = (trackingNumber: string) =>
  prisma.shipment.create({
    data: {
      trackingNumber,
      requestId: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
      // For a return, the correlation_id is the order the return belongs to, not the return_id
      correlationId: ORDER_ID,
      referenceType: 'RETURN',
      referenceId: RETURN_ID,
      leg: 'CUSTOMER_TO_WAREHOUSE',
      originAddress: 'Hoofdstraat 10, 3511 CD Utrecht',
      originCountry: 'NL',
      destinationAddress: 'Industrieweg 1, 4331 AA Middelburg',
      destinationCountry: 'NL',
      weightKg: 1,
      volumeCm3: 5000,
      expectedDeliveryDate: new Date('2026-12-14T14:00:00.000Z'),
      events: { create: { eventType: 'REGISTERED' } },
    },
  });

beforeAll(async () => {
  createTestDatabase('test-advance-shipment');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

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

describe('statusEvent', () => {
  let shipment: Shipment;
  const at = new Date('2026-12-12T09:00:00.000Z');

  beforeEach(async () => {
    shipment = await addReturn('DHL-RETURNAAAA');
  });

  it.each(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'] as const)('makes a %s event that matches the event contract', (status) => {
    expect(DhlEvent.safeParse(statusEvent(shipment, status, at)).success).toBe(true);
  });

  it('keeps the correlation_id of the transport request, also for a return', () => {
    const event = statusEvent(shipment, 'PICKED_UP', at);

    expect(event.correlation_id).toBe(ORDER_ID);
    expect(event.data.reference_id).toBe(RETURN_ID);
  });

  it('gives every event its own event_id', () => {
    expect(statusEvent(shipment, 'PICKED_UP', at).event_id).not.toBe(statusEvent(shipment, 'PICKED_UP', at).event_id);
  });
});

describe('advanceShipment', () => {
  it('refuses the advance and writes nothing when the shipment changed after it was read', async () => {
    await addReturn('DHL-RACEAAAAAA');
    // Another click advances the shipment right after this one read it as REGISTERED
    const shipments = prisma.shipment;
    const racingDb = new Proxy(prisma, {
      get(target, property, receiver) {
        if (property !== 'shipment') return Reflect.get(target, property, receiver);
        return {
          findUnique: async (args: Parameters<typeof shipments.findUnique>[0]) => {
            const read = await shipments.findUnique(args);
            await shipments.update({ where: { trackingNumber: 'DHL-RACEAAAAAA' }, data: { status: 'PICKED_UP' } });
            return read;
          },
        };
      },
    });

    const result = await advanceShipment(racingDb, 'DHL-RACEAAAAAA');

    expect(result).toEqual({
      outcome: 'REFUSED',
      message: 'Shipment DHL-RACEAAAAAA was changed at the same time; reload it and try again',
    });
    expect(await prisma.shipmentEvent.count()).toBe(1);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('rolls back the status and the history when the outbox write fails (US-DHL-13 AC1)', async () => {
    await addReturn('DHL-RLLBACKAAA');
    // Makes every insert into the outbox fail, as the last step of the transaction
    await prisma.$executeRawUnsafe(
      "CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox_event BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END",
    );

    try {
      await expect(advanceShipment(prisma, 'DHL-RLLBACKAAA')).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER fail_outbox');
    }

    const shipment = await prisma.shipment.findUniqueOrThrow({ where: { trackingNumber: 'DHL-RLLBACKAAA' } });
    expect(shipment.status).toBe('REGISTERED');
    expect(await prisma.shipmentEvent.count()).toBe(1);
  });
});
