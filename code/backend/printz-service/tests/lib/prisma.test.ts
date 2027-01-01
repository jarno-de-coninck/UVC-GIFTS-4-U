/**
 * Tests for the PRINTZ database schema (US-PZ-15 AC1, and the order lines of #510).
 *
 * Runs the real migrations on a fresh SQLite file, so these tests prove the
 * migrations create the tables from the PRINTZ ERD.
 *
 * @module tests/lib/prisma
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

const PRINT_JOB_ID = '3c9a1f2e-7b4d-4e8a-9f1c-2d3e4f5a6b7c';
const CAPACITY_DATE = new Date('2026-12-14T00:00:00Z');

const printJob = {
  printJobId: PRINT_JOB_ID,
  orderId: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e',
  orderNumber: 'G4U-2026-000123',
  shipToStreet: 'Edisonweg 4',
  shipToPostalCode: '4382 NW',
  shipToCity: 'Vlissingen',
  shipToCountry: 'NL',
  expectedReadyDate: new Date('2026-12-16T00:00:00Z'),
};

/** Two order lines of the print job, as in the items of print.requested. */
const items = [
  {
    orderItemId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    sku: 'MUG-WHT-330ML-001',
    quantity: 2,
    personalisationType: 'PHOTO' as const,
    personalisationAssetUrl: 'https://example.com/photo.jpg',
  },
  {
    orderItemId: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
    sku: 'TSH-BLK-M-001',
    quantity: 1,
    personalisationType: 'TEXT' as const,
    personalisationText: 'Happy birthday!',
  },
];

beforeAll(async () => {
  createTestDatabase('test-prisma');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.printException.deleteMany();
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  await prisma.dailyCapacity.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PRINTZ database schema', () => {
  it('creates the seven tables from the PRINTZ ERD', async () => {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'`;

    expect(tables.map((table) => table.name).sort()).toEqual([
      'blanks_delivery',
      'daily_capacity',
      'machine_breakdown',
      'outbox_event',
      'print_exception',
      'print_job',
      'print_job_item',
    ]);
  });

  it('stores a new print job as waiting for blanks, not as priority or reprint', async () => {
    const job = await prisma.printJob.create({ data: printJob });

    expect(job.status).toBe('WAITING_FOR_BLANKS');
    expect(job.isPriority).toBe(false);
    expect(job.isReprint).toBe(false);
    expect(job.scheduledDate).toBeNull();
    expect(job.completedAt).toBeNull();
  });

  it('rejects the same print job twice', async () => {
    await prisma.printJob.create({ data: printJob });

    await expect(prisma.printJob.create({ data: printJob })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('stores a print job with its order lines and delivery address', async () => {
    await prisma.printJob.create({ data: { ...printJob, items: { create: items } } });

    const job = await prisma.printJob.findUnique({
      where: { printJobId: PRINT_JOB_ID },
      include: { items: { orderBy: { sku: 'asc' } } },
    });

    expect(job).toMatchObject({ orderNumber: 'G4U-2026-000123', shipToCity: 'Vlissingen', shipToCountry: 'NL' });
    expect(job?.actionId).toBeNull();
    expect(job?.items).toHaveLength(2);
    expect(job?.items[0]).toMatchObject({ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisationType: 'PHOTO' });
    expect(job?.items[1]).toMatchObject({ sku: 'TSH-BLK-M-001', personalisationText: 'Happy birthday!' });
  });

  it('stores a reprint of the same order item as a new print job', async () => {
    const firstItem = items[0]!;
    await prisma.printJob.create({ data: { ...printJob, items: { create: [firstItem] } } });

    await prisma.printJob.create({
      data: {
        ...printJob,
        printJobId: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a',
        isReprint: true,
        actionId: 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f',
        items: { create: [firstItem] },
      },
    });

    expect(await prisma.printJobItem.count({ where: { orderItemId: firstItem.orderItemId } })).toBe(2);
  });

  it('rejects an order line for a print job that does not exist', async () => {
    await expect(
      prisma.printJobItem.create({ data: { ...items[0]!, printJobId: 'does-not-exist' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('stores print exceptions for a print job', async () => {
    await prisma.printJob.create({ data: printJob });
    await prisma.printException.create({
      data: {
        printJobId: PRINT_JOB_ID,
        exceptionType: 'MACHINE_BREAKDOWN',
        problemDimension: 'TIME',
        reason: 'Print head broken',
        revisedReadyDate: new Date('2026-12-18T00:00:00Z'),
      },
    });

    const job = await prisma.printJob.findUnique({
      where: { printJobId: PRINT_JOB_ID },
      include: { printExceptions: true },
    });

    expect(job?.printExceptions).toHaveLength(1);
    expect(job?.printExceptions[0]).toMatchObject({ exceptionType: 'MACHINE_BREAKDOWN', problemDimension: 'TIME' });
  });

  it('rejects an exception for a print job that does not exist', async () => {
    await expect(
      prisma.printException.create({
        data: {
          printJobId: 'does-not-exist',
          exceptionType: 'PRINT_FAILED',
          problemDimension: 'QUALITY',
          reason: 'Photo printed blurry',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('schedules a print job on a day with a daily capacity', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: CAPACITY_DATE, maxJobsPerDay: 40 } });
    await prisma.printJob.create({ data: { ...printJob, scheduledDate: CAPACITY_DATE } });

    const day = await prisma.dailyCapacity.findUnique({
      where: { capacityDate: CAPACITY_DATE },
      include: { printJobs: true },
    });

    expect(day?.maxJobsPerDay).toBe(40);
    expect(day?.printJobs.map((job) => job.printJobId)).toEqual([PRINT_JOB_ID]);
  });

  it('rejects scheduling a print job on a day without a daily capacity', async () => {
    await expect(prisma.printJob.create({ data: { ...printJob, scheduledDate: CAPACITY_DATE } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('stores an outbox event as pending', async () => {
    await prisma.outboxEvent.create({
      data: {
        eventType: 'print.started',
        correlationId: printJob.orderId,
        payload: JSON.stringify({ print_job_id: PRINT_JOB_ID }),
      },
    });

    const event = await prisma.outboxEvent.findFirst();

    expect(event?.publishedAt).toBeNull();
  });
});
