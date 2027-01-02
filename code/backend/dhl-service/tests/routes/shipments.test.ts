/**
 * Supertest tests for the shipment endpoints (US-DHL-04 AC1-AC5, US-DHL-05 AC1
 * backend part, US-DHL-13 AC1).
 *
 * Mounts the router on its own Express app with a real, migrated SQLite test
 * database, so the tests prove what the API returns from the DHL database and
 * what it writes to it.
 *
 * @module tests/routes/shipments
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient, ShipmentStatus, TransportLeg } from '../../src/generated/prisma/client.js';
import { DhlEvent } from '../../src/messaging/schemas.js';
import { createShipmentsRouter } from '../../src/routes/shipments.js';

const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';
const REQUEST_ID = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const UNKNOWN = 'DHL-UNKNOWN000';

let prisma: PrismaClient;
let app: express.Express;

type NewShipment = {
  trackingNumber: string;
  leg?: TransportLeg;
  status?: ShipmentStatus;
  /** The statuses in its history, oldest first; just REGISTERED by default. */
  history?: ShipmentStatus[];
  createdAt?: string;
  weightKg?: number;
};

/** Saves a shipment from PRINTZ to the customer, as the transport request consumer does. */
async function addShipment({
  trackingNumber,
  leg = 'PRINTZ_TO_CUSTOMER',
  status = 'REGISTERED',
  history = ['REGISTERED'],
  createdAt = '2026-12-11T14:00:00.000Z',
  weightKg = 2.5,
}: NewShipment) {
  const created = new Date(createdAt);
  return prisma.shipment.create({
    data: {
      trackingNumber,
      requestId: REQUEST_ID,
      correlationId: ORDER_ID,
      referenceType: leg === 'SUPPLIER_TO_WAREHOUSE' ? 'RESTOCK_ORDER' : 'ORDER',
      referenceId: ORDER_ID,
      leg,
      originAddress: 'Printstraat 5, 4331 BB Middelburg',
      originCountry: 'NL',
      destinationAddress: 'Hoofdstraat 10, 3511 CD Utrecht',
      destinationCountry: 'NL',
      weightKg,
      volumeCm3: 12000,
      status,
      expectedDeliveryDate: new Date('2026-12-14T14:00:00.000Z'),
      createdAt: created,
      // One minute apart, so the order of the history is fixed
      events: {
        create: history.map((eventType, i) => ({ eventType, occurredAt: new Date(created.getTime() + i * 60_000) })),
      },
    },
  });
}

const advance = (trackingNumber: string) => request(app).post(`/shipments/${trackingNumber}/advance`);

/** The events in the outbox, oldest first, parsed. */
async function outboxEvents() {
  const rows = await prisma.outboxEvent.findMany({ orderBy: { createdAt: 'asc' } });
  return rows.map((row) => ({ ...row, event: JSON.parse(row.payload) as DhlEvent }));
}

const historyOf = async (trackingNumber: string) =>
  (
    await prisma.shipmentEvent.findMany({
      where: { shipment: { trackingNumber } },
      orderBy: { occurredAt: 'asc' },
    })
  ).map((event) => event.eventType);

beforeAll(async () => {
  createTestDatabase('test-shipments-api');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  app = express().use(express.json()).use(createShipmentsRouter(prisma));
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

describe('GET /shipments', () => {
  it('returns every shipment with the fields of the API specification (US-DHL-05 AC1)', async () => {
    const shipment = await addShipment({ trackingNumber: 'DHL-AAAAAAAAAA' });

    const res = await request(app).get('/shipments');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          shipment_id: shipment.shipmentId,
          tracking_number: 'DHL-AAAAAAAAAA',
          request_id: REQUEST_ID,
          correlation_id: ORDER_ID,
          leg: 'PRINTZ_TO_CUSTOMER',
          reference_type: 'ORDER',
          reference_id: ORDER_ID,
          is_redelivery: false,
          origin_address: 'Printstraat 5, 4331 BB Middelburg',
          origin_country: 'NL',
          destination_address: 'Hoofdstraat 10, 3511 CD Utrecht',
          destination_country: 'NL',
          weight_kg: 2.5,
          volume_cm3: 12000,
          status: 'REGISTERED',
          van_type: 'SMALL_VAN',
          van_count: 1,
          expected_delivery_date: '2026-12-14T14:00:00.000Z',
          created_at: '2026-12-11T14:00:00.000Z',
          history: [
            {
              event_id: expect.any(String),
              event_type: 'REGISTERED',
              exception_type: null,
              problem_dimension: null,
              reason: null,
              revised_delivery_date: null,
              occurred_at: '2026-12-11T14:00:00.000Z',
            },
          ],
        },
      ],
      page: 1,
      page_size: 25,
      total: 1,
    });
  });

  it('returns the newest shipment first', async () => {
    await addShipment({ trackingNumber: 'DHL-PREVAAAAAA', createdAt: '2026-12-10T10:00:00Z' });
    await addShipment({ trackingNumber: 'DHL-NEWERAAAAA', createdAt: '2026-12-11T10:00:00Z' });

    const res = await request(app).get('/shipments');

    expect(res.body.data.map((s: { tracking_number: string }) => s.tracking_number)).toEqual([
      'DHL-NEWERAAAAA',
      'DHL-PREVAAAAAA',
    ]);
  });

  it('returns an empty page when there are no shipments', async () => {
    const res = await request(app).get('/shipments');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], page: 1, page_size: 25, total: 0 });
  });

  it('filters on leg and status, and counts only the matching shipments', async () => {
    await addShipment({ trackingNumber: 'DHL-PZCUSTREGA', leg: 'PRINTZ_TO_CUSTOMER' });
    await addShipment({ trackingNumber: 'DHL-WHPZREGAAA', leg: 'WAREHOUSE_TO_PRINTZ' });
    await addShipment({
      trackingNumber: 'DHL-WHPZPCKAAA',
      leg: 'WAREHOUSE_TO_PRINTZ',
      status: 'PICKED_UP',
      history: ['REGISTERED', 'PICKED_UP'],
    });

    const byLeg = await request(app).get('/shipments?leg=WAREHOUSE_TO_PRINTZ');
    const byStatus = await request(app).get('/shipments?status=PICKED_UP');
    const byBoth = await request(app).get('/shipments?leg=WAREHOUSE_TO_PRINTZ&status=REGISTERED');

    const trackingNumbers = (res: request.Response) =>
      res.body.data.map((s: { tracking_number: string }) => s.tracking_number).sort();
    expect(trackingNumbers(byLeg)).toEqual(['DHL-WHPZPCKAAA', 'DHL-WHPZREGAAA']);
    expect(byLeg.body.total).toBe(2);
    expect(trackingNumbers(byStatus)).toEqual(['DHL-WHPZPCKAAA']);
    expect(trackingNumbers(byBoth)).toEqual(['DHL-WHPZREGAAA']);
    expect(byBoth.body.total).toBe(1);
  });

  it('returns the requested page with the total number of shipments', async () => {
    for (let day = 1; day <= 3; day++) {
      await addShipment({ trackingNumber: `DHL-PAGEAAAAA${day + 1}`, createdAt: `2026-12-0${day}T10:00:00Z` });
    }

    const res = await request(app).get('/shipments?page=2&page_size=2');

    expect(res.body.data.map((s: { tracking_number: string }) => s.tracking_number)).toEqual(['DHL-PAGEAAAAA2']);
    expect(res.body).toMatchObject({ page: 2, page_size: 2, total: 3 });
  });

  it.each([
    ['an unknown leg', 'leg=HK_TO_PRINTZ'],
    ['an unknown status', 'status=LOST'],
    ['a lowercase status', 'status=registered'],
    ['page 0', 'page=0'],
    ['a page_size that is not a number', 'page_size=all'],
  ])('returns 400 VALIDATION_FAILED for %s', async (_case, query) => {
    const res = await request(app).get(`/shipments?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('GET /shipments/stream (US-DHL-05 AC2)', () => {
  it('answers with the live stream, not as a tracking number', async () => {
    // A HEAD request ends as soon as the headers are in, so the open stream doesn't keep the test waiting
    const res = await request(app).head('/shipments/stream');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream');
  });
});

describe('GET /shipments/:trackingNumber', () => {
  it('returns the shipment with its whole history, oldest first', async () => {
    await addShipment({
      trackingNumber: 'DHL-HSTRYAAAAA',
      status: 'IN_TRANSIT',
      history: ['REGISTERED', 'PICKED_UP', 'IN_TRANSIT'],
    });

    const res = await request(app).get('/shipments/DHL-HSTRYAAAAA');

    expect(res.status).toBe(200);
    expect(res.body.tracking_number).toBe('DHL-HSTRYAAAAA');
    expect(res.body.status).toBe('IN_TRANSIT');
    expect(res.body.history.map((event: { event_type: string }) => event.event_type)).toEqual([
      'REGISTERED',
      'PICKED_UP',
      'IN_TRANSIT',
    ]);
  });

  it('calculates the van estimate from the van capacity table (US-DHL-03)', async () => {
    await addShipment({ trackingNumber: 'DHL-HEAVYAAAAA', weightKg: 4000 });

    const res = await request(app).get('/shipments/DHL-HEAVYAAAAA');

    expect(res.body).toMatchObject({ van_type: 'LARGE_VAN', van_count: 3 });
  });

  it('returns 404 NOT_FOUND for an unknown tracking number', async () => {
    const res = await request(app).get(`/shipments/${UNKNOWN}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Shipment ${UNKNOWN} does not exist` } });
  });
});

describe('POST /shipments/:trackingNumber/advance', () => {
  it('moves a shipment from REGISTERED to PICKED_UP to IN_TRANSIT to DELIVERED (US-DHL-04 AC1-AC3)', async () => {
    await addShipment({ trackingNumber: 'DHL-ADVANCEAAA' });

    const statuses = [];
    for (let i = 0; i < 3; i++) {
      const res = await advance('DHL-ADVANCEAAA');
      expect(res.status).toBe(200);
      statuses.push(res.body.status);
    }

    expect(statuses).toEqual(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']);
  });

  it('saves one SHIPMENT_EVENT with the time for every step (US-DHL-04 AC5)', async () => {
    await addShipment({ trackingNumber: 'DHL-ADVANCEAAA' });

    await advance('DHL-ADVANCEAAA');
    await advance('DHL-ADVANCEAAA');
    const res = await advance('DHL-ADVANCEAAA');

    expect(await historyOf('DHL-ADVANCEAAA')).toEqual(['REGISTERED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED']);
    // The response has the new history too
    expect(res.body.history.map((event: { event_type: string }) => event.event_type)).toEqual([
      'REGISTERED',
      'PICKED_UP',
      'IN_TRANSIT',
      'DELIVERED',
    ]);
    for (const event of res.body.history) {
      expect(event.occurred_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
  });

  it('writes one status event per step to the outbox, in order (US-DHL-13 AC1)', async () => {
    await addShipment({ trackingNumber: 'DHL-ADVANCEAAA' });

    await advance('DHL-ADVANCEAAA');
    await advance('DHL-ADVANCEAAA');
    await advance('DHL-ADVANCEAAA');

    const events = await outboxEvents();
    expect(events.map((row) => row.eventType)).toEqual([
      'shipment.picked_up',
      'shipment.in_transit',
      'shipment.delivered',
    ]);
    expect(events.every((row) => row.publishedAt === null)).toBe(true);
  });

  it('publishes events that match the event contract, with the tracking number, order, leg and time (US-DHL-04 AC1, US-DHL-02 AC3)', async () => {
    const shipment = await addShipment({ trackingNumber: 'DHL-ADVANCEAAA' });

    const res = await advance('DHL-ADVANCEAAA');

    const [row] = await outboxEvents();
    const pickedUpAt = res.body.history[1].occurred_at;
    expect(DhlEvent.safeParse(row.event).success).toBe(true);
    expect(row.event).toMatchObject({
      event_type: 'shipment.picked_up',
      producer: 'DHL',
      // The same as shipment.registered, so every event of the order can be followed
      correlation_id: ORDER_ID,
      occurred_at: pickedUpAt,
      data: {
        shipment_id: shipment.shipmentId,
        tracking_number: 'DHL-ADVANCEAAA',
        request_id: REQUEST_ID,
        leg: 'PRINTZ_TO_CUSTOMER',
        reference_type: 'ORDER',
        reference_id: ORDER_ID,
        is_redelivery: false,
        picked_up_at: pickedUpAt,
      },
    });
    expect(row.event).not.toHaveProperty('causation_id');
    expect(row.correlationId).toBe(ORDER_ID);
  });

  it('sends delivered_at in shipment.delivered', async () => {
    await addShipment({
      trackingNumber: 'DHL-NTRANSTAAA',
      status: 'IN_TRANSIT',
      history: ['REGISTERED', 'PICKED_UP', 'IN_TRANSIT'],
    });

    const res = await advance('DHL-NTRANSTAAA');

    const [row] = await outboxEvents();
    expect(DhlEvent.safeParse(row.event).success).toBe(true);
    expect(row.event.data).toMatchObject({ delivered_at: res.body.history[3].occurred_at });
  });

  it('continues a delayed shipment from the last step it reached', async () => {
    await addShipment({
      trackingNumber: 'DHL-DELAYEDAAA',
      status: 'DELAYED',
      history: ['REGISTERED', 'PICKED_UP', 'DELAYED'],
    });

    const res = await advance('DHL-DELAYEDAAA');

    expect(res.body.status).toBe('IN_TRANSIT');
    expect((await outboxEvents()).map((row) => row.eventType)).toEqual(['shipment.in_transit']);
  });

  it('returns 404 NOT_FOUND for an unknown tracking number and writes nothing', async () => {
    const res = await advance(UNKNOWN);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('POST /shipments/:trackingNumber/advance on a shipment that cannot move on (US-DHL-04 AC4)', () => {
  it('returns 409 CONFLICT for a delivered shipment, and saves and publishes nothing', async () => {
    await addShipment({
      trackingNumber: 'DHL-DELVEREDAA',
      status: 'DELIVERED',
      history: ['REGISTERED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'],
    });

    const res = await advance('DHL-DELVEREDAA');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: 'Shipment DHL-DELVEREDAA is already delivered' } });
    expect(await historyOf('DHL-DELVEREDAA')).toEqual(['REGISTERED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED']);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns 409 CONFLICT for a failed shipment, and saves and publishes nothing', async () => {
    await addShipment({ trackingNumber: 'DHL-FALEDAAAAA', status: 'FAILED', history: ['REGISTERED', 'PICKED_UP', 'FAILED'] });

    const res = await advance('DHL-FALEDAAAAA');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect((await prisma.shipment.findUniqueOrThrow({ where: { trackingNumber: 'DHL-FALEDAAAAA' } })).status).toBe('FAILED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('never skips or repeats a step when two advances arrive at the same time', async () => {
    await addShipment({ trackingNumber: 'DHL-TWCLCKSAAA' });

    const responses = await Promise.all([advance('DHL-TWCLCKSAAA'), advance('DHL-TWCLCKSAAA')]);

    // Either both went through one after the other, or the second was refused: never a skipped or double step
    const advanced = responses.filter((res) => res.status === 200).length;
    expect(responses.every((res) => res.status === 200 || res.status === 409)).toBe(true);
    expect(await historyOf('DHL-TWCLCKSAAA')).toEqual(['REGISTERED', 'PICKED_UP', 'IN_TRANSIT'].slice(0, advanced + 1));
    expect(await prisma.outboxEvent.count()).toBe(advanced);
  });
});
