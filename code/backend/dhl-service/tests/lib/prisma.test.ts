/**
 * Tests for the DHL database schema (US-DHL-16 AC2).
 *
 * Runs the real migrations on a fresh SQLite file, so these tests prove the
 * migrations create the tables from the DHL ERD and fill the van capacity table.
 *
 * @module tests/lib/prisma
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

const shipment = {
  trackingNumber: 'DHL-TEST-0001',
  requestId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
  correlationId: 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f',
  referenceType: 'ORDER',
  referenceId: 'b7d2c1e4-3a5f-4c6d-9e8f-1a2b3c4d5e6f',
  leg: 'PRINTZ_TO_CUSTOMER',
  originAddress: 'Printstraat 1, 1234 AB Amsterdam',
  originCountry: 'NL',
  destinationAddress: 'Hoofdstraat 10, 5678 CD Utrecht',
  destinationCountry: 'NL',
  weightKg: 1.25,
  volumeCm3: 4000,
  expectedDeliveryDate: new Date('2026-12-16T00:00:00Z'),
} as const;

beforeAll(async () => {
  createTestDatabase('test-prisma');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.shipmentEvent.deleteMany();
  await prisma.shipment.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('DHL database schema', () => {
  it('creates the tables from the DHL ERD, the van capacity table and the outbox', async () => {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'`;

    expect(tables.map((table) => table.name).sort()).toEqual([
      'outbox_event',
      'shipment',
      'shipment_event',
      'van_capacity',
    ]);
  });

  it('fills the van capacity table with van types from small to large', async () => {
    const vans = await prisma.vanCapacity.findMany({ orderBy: { maxVolumeCm3: 'asc' } });

    expect(vans.map((van) => van.vanType)).toEqual(['SMALL_VAN', 'MEDIUM_VAN', 'LARGE_VAN']);
    for (const van of vans) {
      expect(van.maxWeightKg.toNumber()).toBeGreaterThan(0);
      expect(van.maxVolumeCm3.toNumber()).toBeGreaterThan(0);
    }
  });

  it('stores a new shipment as registered and not as a re-delivery', async () => {
    const created = await prisma.shipment.create({ data: shipment });

    expect(created.status).toBe('REGISTERED');
    expect(created.isRedelivery).toBe(false);
    expect(created.weightKg.toNumber()).toBe(1.25);
  });

  it('rejects the same tracking number twice', async () => {
    await prisma.shipment.create({ data: shipment });

    await expect(prisma.shipment.create({ data: shipment })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('allows a re-delivery with the same request id and its own tracking number', async () => {
    await prisma.shipment.create({ data: shipment });
    const redelivery = await prisma.shipment.create({
      data: { ...shipment, trackingNumber: 'DHL-TEST-0002', isRedelivery: true },
    });

    expect(redelivery.requestId).toBe(shipment.requestId);
  });

  it('stores the history of a shipment, including an exception', async () => {
    const created = await prisma.shipment.create({ data: shipment });
    await prisma.shipmentEvent.create({ data: { shipmentId: created.shipmentId, eventType: 'REGISTERED' } });
    await prisma.shipmentEvent.create({
      data: {
        shipmentId: created.shipmentId,
        eventType: 'DELAYED',
        exceptionType: 'VEHICLE_SHORTAGE',
        problemDimension: 'QUANTITY',
        reason: 'Not enough vans available today',
        revisedDeliveryDate: new Date('2026-12-18T00:00:00Z'),
      },
    });

    const withHistory = await prisma.shipment.findUnique({
      where: { trackingNumber: shipment.trackingNumber },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });

    expect(withHistory?.events.map((event) => event.eventType)).toEqual(['REGISTERED', 'DELAYED']);
    expect(withHistory?.events[0]?.problemDimension).toBeNull();
  });

  it('rejects an event for a shipment that does not exist', async () => {
    await expect(
      prisma.shipmentEvent.create({ data: { shipmentId: 'does-not-exist', eventType: 'PICKED_UP' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('stores an outbox event as not published yet', async () => {
    await prisma.outboxEvent.create({
      data: {
        eventType: 'shipment.registered',
        correlationId: shipment.referenceId,
        payload: JSON.stringify({ tracking_number: shipment.trackingNumber }),
      },
    });

    const event = await prisma.outboxEvent.findFirst();

    expect(event?.publishedAt).toBeNull();
  });
});
