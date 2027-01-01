/**
 * Supertest tests for the print job endpoints (US-PZ-02 AC1-AC4, US-PZ-03 AC1).
 *
 * Mounts the router on its own Express app with a real, migrated SQLite test
 * database, so the tests prove what the API returns from the PRINTZ database.
 *
 * @module tests/routes/printJobs
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { createPrintJobsRouter } from '../../src/routes/printJobs.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

let prisma: PrismaClient;
let app: express.Express;

/** Saves the print job of `printRequested()` the way the consumer does, then gives it `status`. */
const addPrintJob = async (status: PrintJobStatus = 'QUEUED') => {
  await new PrintRequestConsumer(prisma).handle(printRequested());
  await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
};

const advance = (printJobId = PRINT_JOB_ID) => request(app).post(`/print-jobs/${printJobId}/advance`);

beforeAll(async () => {
  createTestDatabase('test-print-jobs-api');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  // express.json() as in app.ts
  app = express().use(express.json()).use(createPrintJobsRouter(prisma));
});

beforeEach(async () => {
  await prisma.machineBreakdown.deleteMany();
  await prisma.outboxEvent.deleteMany();
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /print-jobs/:printJobId/advance', () => {
  it('returns 409 CONFLICT and keeps the job QUEUED while the printer is broken down (US-PZ-09 AC3)', async () => {
    await addPrintJob();
    await prisma.machineBreakdown.create({ data: { reason: 'Printer 2 broke down', delayHours: 24, brokeDownAt: new Date() } });

    const res = await advance().expect(409);

    expect(res.body).toEqual({
      error: {
        code: 'CONFLICT',
        message: `The printer is broken down, so print job ${PRINT_JOB_ID} cannot be printed until the repair is confirmed`,
      },
    });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe('QUEUED');
  });

  it('returns 200 with the job in status PRINTING', async () => {
    await addPrintJob();

    const res = await advance().expect(200);

    expect(res.body).toMatchObject({ print_job_id: PRINT_JOB_ID, status: 'PRINTING' });
  });

  it('returns the PrintJob with the fields of the API specification', async () => {
    await addPrintJob();

    const res = await advance().expect(200);

    expect(res.body).toEqual({
      print_job_id: PRINT_JOB_ID,
      order_id: ORDER_ID,
      order_number: 'G4U-2026-000123',
      is_priority: false,
      is_reprint: false,
      action_id: null,
      status: 'PRINTING',
      ship_to: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
      // Planned on the first day with free capacity (US-PZ-06 AC2): midnight UTC of today
      scheduled_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/),
      expected_ready_date: '2026-12-16T00:00:00.000Z',
      created_at: expect.any(String),
      completed_at: null,
      items: expect.arrayContaining(printRequested().data.items),
    });
    expect(res.body.items).toHaveLength(2);
  });

  it('returns each personalisation with only the field of its type', async () => {
    await addPrintJob();

    const res = await advance().expect(200);

    const bySku = Object.fromEntries(res.body.items.map((item: { sku: string; personalisation: object }) => [item.sku, item.personalisation]));
    expect(bySku['MUG-WHT-330ML-001']).toEqual({ type: 'PHOTO', asset_url: 'https://cdn.gifts4u.local/uploads/photo-123.jpg' });
    expect(bySku['TSH-BLK-M-001']).toEqual({ type: 'TEXT', text: 'Happy birthday!' });
  });

  it('puts exactly one print.started in the outbox', async () => {
    await addPrintJob();

    await advance().expect(200);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows.map((row) => [row.eventType, row.correlationId])).toEqual([['print.started', ORDER_ID]]);
  });

  it('returns 200 with the job in status PRINTED and its completed_at for a printing job (AC2)', async () => {
    await addPrintJob('PRINTING');

    const res = await advance().expect(200);

    expect(res.body).toMatchObject({ print_job_id: PRINT_JOB_ID, status: 'PRINTED', completed_at: expect.any(String) });
  });

  it('puts exactly one print.completed with the number of printed products in the outbox (AC2)', async () => {
    await addPrintJob('PRINTING');

    await advance().expect(200);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows.map((row) => [row.eventType, JSON.parse(row.payload).data.quantity_printed])).toEqual([['print.completed', 3]]);
  });

  it('returns 200 with the job in status READY_TO_SHIP for a printed job (AC3)', async () => {
    await addPrintJob('PRINTED');

    const res = await advance().expect(200);

    expect(res.body).toMatchObject({ print_job_id: PRINT_JOB_ID, status: 'READY_TO_SHIP' });
  });

  it('puts exactly one print.ready_to_ship with the parcel of the job in the outbox (AC3)', async () => {
    await addPrintJob('PRINTED');

    await advance().expect(200);

    const rows = await prisma.outboxEvent.findMany({ where: { eventType: 'print.ready_to_ship' } });
    expect(rows.map((row) => JSON.parse(row.payload).data.parcel)).toEqual([{ weight_kg: 0.87, volume_cm3: 4100 }]);
  });

  it('asks DHL for transport to the customer when the job is ready to ship (US-PZ-03 AC1)', async () => {
    await addPrintJob('PRINTED');

    await advance().expect(200);

    const [row] = await prisma.outboxEvent.findMany({ where: { eventType: 'transport.requested' } });
    expect(JSON.parse(row!.payload).data).toMatchObject({ leg: 'PRINTZ_TO_CUSTOMER', reference_id: ORDER_ID, parcel: { weight_kg: 0.87, volume_cm3: 4100 } });
  });

  it('takes a queued job through every step with three advances, and then refuses a fourth', async () => {
    await addPrintJob();

    const statuses = [];
    for (let step = 0; step < 3; step++) statuses.push((await advance().expect(200)).body.status);
    await advance().expect(409);

    expect(statuses).toEqual(['PRINTING', 'PRINTED', 'READY_TO_SHIP']);
    // Sorted by name, not by time: two quick requests can get the same millisecond
    const types = (await prisma.outboxEvent.findMany()).map((row) => row.eventType).sort();
    expect(types).toEqual(['print.completed', 'print.ready_to_ship', 'print.started', 'transport.requested']);
  });

  it('returns 404 for an unknown print job', async () => {
    const res = await advance(UNKNOWN_ID).expect(404);

    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Print job ${UNKNOWN_ID} does not exist` } });
  });

  it.each<[PrintJobStatus, string]>([
    ['WAITING_FOR_BLANKS', 'is still waiting for its blanks, so it cannot be printed yet'],
    ['READY_TO_SHIP', 'is already ready to ship, so it has no next status'],
    ['FAILED', 'failed, so it has to be put back in the queue with print-again first'],
  ])('returns 409 for a job that is %s, without a change or an outbox row (AC4)', async (status, reason) => {
    await addPrintJob(status);

    const res = await advance().expect(409);

    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: `Print job ${PRINT_JOB_ID} ${reason}` } });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe(status);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('never lets a queued job skip to READY_TO_SHIP: one advance is one step (AC4)', async () => {
    await addPrintJob();

    const res = await advance().expect(200);

    expect(res.body.status).toBe('PRINTING');
  });

  it('returns 409 when another request moved the job after it was read, e.g. a double click (AC4)', async () => {
    // This request reads the job as QUEUED, but another request already moved it to PRINTING
    await addPrintJob('PRINTING');
    const job = await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID }, include: { items: true } });
    jest.spyOn(prisma.printJob, 'findUnique').mockResolvedValueOnce({ ...job, status: 'QUEUED' } as never);

    const res = await advance().expect(409);

    expect(res.body.error).toEqual({ code: 'CONFLICT', message: `Print job ${PRINT_JOB_ID} was just moved to PRINTING by another request` });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe('PRINTING');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns 500 and does not crash when the database fails', async () => {
    jest.spyOn(prisma.printJob, 'findUnique').mockRejectedValueOnce(new Error('database is locked'));
    // Express logs the error of the default error handler
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await advance().expect(500);
  });
});

describe('GET /print-jobs', () => {
  const B2B_JOB_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';

  it('returns the print queue with the B2B job first, as PrintJobs (US-PZ-04)', async () => {
    await addPrintJob();
    const event = printRequested();
    await new PrintRequestConsumer(prisma).handle({ ...event, data: { ...event.data, print_job_id: B2B_JOB_ID, is_priority: true } });

    const res = await request(app).get('/print-jobs').expect(200);

    expect(res.body.data.map((job: { print_job_id: string }) => job.print_job_id)).toEqual([B2B_JOB_ID, PRINT_JOB_ID]);
    expect(res.body.data[0]).toMatchObject({ is_priority: true, status: 'WAITING_FOR_BLANKS', items: expect.any(Array) });
  });

  it('returns an empty list when there are no print jobs', async () => {
    const res = await request(app).get('/print-jobs').expect(200);

    expect(res.body).toEqual({ data: [], page: 1, page_size: 25, total: 0 });
  });

  it('returns the page that page and page_size ask for, with the total', async () => {
    await addPrintJob();
    const event = printRequested();
    await new PrintRequestConsumer(prisma).handle({ ...event, data: { ...event.data, print_job_id: B2B_JOB_ID, is_priority: true } });

    const res = await request(app).get('/print-jobs?page=2&page_size=1').expect(200);

    expect(res.body).toMatchObject({ page: 2, page_size: 1, total: 2 });
    expect(res.body.data.map((job: { print_job_id: string }) => job.print_job_id)).toEqual([PRINT_JOB_ID]);
  });

  it.each([
    ['page', 'page=0'],
    ['page', 'page=-1'],
    ['page', 'page=1.5'],
    ['page_size', 'page_size=abc'],
    ['page_size', 'page_size='],
  ])('returns 400 for an invalid %s: %s', async (name, query) => {
    const res = await request(app).get(`/print-jobs?${query}`).expect(400);

    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: `${name} must be a positive whole number` } });
  });

  it('returns 500 and does not crash when the database fails', async () => {
    // The page and the total are read in one transaction
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));
    // Express logs the error of the default error handler
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await request(app).get('/print-jobs').expect(500);
  });
});

describe('GET /print-jobs/:printJobId', () => {
  it('returns the PrintJob with the fields of the API specification', async () => {
    await addPrintJob();

    const res = await request(app).get(`/print-jobs/${PRINT_JOB_ID}`).expect(200);

    expect(res.body).toMatchObject({ print_job_id: PRINT_JOB_ID, order_id: ORDER_ID, status: 'QUEUED' });
    expect(res.body.items).toHaveLength(2);
  });

  it('returns 404 for an unknown print job', async () => {
    const res = await request(app).get(`/print-jobs/${UNKNOWN_ID}`).expect(404);

    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Print job ${UNKNOWN_ID} does not exist` } });
  });
});

describe('POST /print-jobs/:printJobId/print-again (US-PZ-10 AC3)', () => {
  const printAgain = (printJobId = PRINT_JOB_ID) => request(app).post(`/print-jobs/${printJobId}/print-again`);

  it('returns 200 with the failed job back in status QUEUED, as a PrintJob', async () => {
    await addPrintJob('FAILED');

    const res = await printAgain().expect(200);

    expect(res.body).toMatchObject({ print_job_id: PRINT_JOB_ID, order_id: ORDER_ID, status: 'QUEUED' });
    expect(res.body.items).toHaveLength(2);
  });

  it('lets the next advance start printing the job again', async () => {
    await addPrintJob('FAILED');
    await printAgain().expect(200);

    const res = await advance().expect(200);

    expect(res.body.status).toBe('PRINTING');
  });

  it('returns 404 for an unknown print job', async () => {
    const res = await printAgain(UNKNOWN_ID).expect(404);

    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Print job ${UNKNOWN_ID} does not exist` } });
  });

  it('returns 409 for a job that did not fail and changes nothing', async () => {
    await addPrintJob('PRINTING');

    const res = await printAgain().expect(409);

    expect(res.body).toEqual({
      error: {
        code: 'CONFLICT',
        message: `Print job ${PRINT_JOB_ID} is PRINTING, so it did not fail and cannot be printed again`,
      },
    });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe('PRINTING');
  });

  it('returns 500 and does not crash when the database fails', async () => {
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));
    // Express logs the error of the default error handler
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await printAgain().expect(500);
  });
});
