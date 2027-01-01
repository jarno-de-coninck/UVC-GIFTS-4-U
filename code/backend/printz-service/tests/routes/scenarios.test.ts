/**
 * Supertest tests for the scenario and machine endpoints (US-PZ-09 and US-PZ-10).
 *
 * Mounts the router on its own Express app with a real, migrated SQLite test
 * database, so the tests prove what the API saves in the PRINTZ database.
 *
 * @module tests/routes/scenarios
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { createScenariosRouter } from '../../src/routes/scenarios.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

let prisma: PrismaClient;
let app: express.Express;

const breakDown = (body: unknown) => request(app).post('/scenarios/machine-breakdown').send(body as object);

beforeAll(async () => {
  createTestDatabase('test-scenarios-api');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  // express.json() as in app.ts
  app = express().use(express.json()).use(createScenariosRouter(prisma));
});

beforeEach(async () => {
  await prisma.machineBreakdown.deleteMany();
  await prisma.outboxEvent.deleteMany();
  await prisma.printException.deleteMany();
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

describe('POST /scenarios/machine-breakdown', () => {
  it('returns 202 with the affected orders and writes their print.delayed to the outbox (AC1 + AC2)', async () => {
    await new PrintRequestConsumer(prisma).handle(printRequested());
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status: 'QUEUED' } });

    const res = await breakDown({ reason: 'Print head of printer 2 broke down', delay_hours: 24 }).expect(202);

    expect(res.body).toEqual({ affected_order_ids: [ORDER_ID] });
    expect(await prisma.printException.count()).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'print.delayed' } })).toBe(1);
  });

  it('returns 202 with no orders when no job is on the machine', async () => {
    const res = await breakDown({ reason: 'Printer 2 broke down', delay_hours: 2 }).expect(202);

    expect(res.body).toEqual({ affected_order_ids: [] });
  });

  it.each([
    ['without a reason', { delay_hours: 24 }, 'reason: Invalid input: expected string, received undefined'],
    ['with an empty reason', { reason: '  ', delay_hours: 24 }, 'reason: Too small: expected string to have >=1 characters'],
    ['without delay_hours', { reason: 'Printer 2 broke down' }, 'delay_hours: Invalid input: expected number, received undefined'],
    ['with delay_hours 0', { reason: 'Printer 2 broke down', delay_hours: 0 }, 'delay_hours: Too small: expected number to be >=1'],
    ['with delay_hours 1.5', { reason: 'Printer 2 broke down', delay_hours: 1.5 }, 'delay_hours: Invalid input: expected int, received number'],
  ])('returns 400 VALIDATION_FAILED %s and saves nothing', async (_name, body, message) => {
    const res = await breakDown(body).expect(400);

    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message } });
    expect(await prisma.printException.count()).toBe(0);
  });

  it('returns 500 and does not crash when the database fails', async () => {
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));
    // Express logs the error of the default error handler
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await breakDown({ reason: 'Printer 2 broke down', delay_hours: 2 }).expect(500);
  });
});

describe('POST /print-jobs/:printJobId/scenarios/print-failed', () => {
  const failPrint = (body: unknown, printJobId = PRINT_JOB_ID) =>
    request(app).post(`/print-jobs/${printJobId}/scenarios/print-failed`).send(body as object);

  /** Saves the print job of printRequested() with `status`. */
  const addJob = async (status: PrintJobStatus) => {
    await new PrintRequestConsumer(prisma).handle(printRequested());
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
  };

  it('returns 202 with the order, makes the job FAILED and writes print.failed to the outbox (AC1 + AC2)', async () => {
    await addJob('PRINTING');

    const res = await failPrint({ reason: 'The photo is printed blurry' }).expect(202);

    expect(res.body).toEqual({ affected_order_ids: [ORDER_ID] });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe('FAILED');
    expect(await prisma.printException.count({ where: { exceptionType: 'PRINT_FAILED' } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'print.failed' } })).toBe(1);
  });

  it('returns 404 NOT_FOUND for a job that does not exist', async () => {
    const res = await failPrint({ reason: 'The photo is printed blurry' }).expect(404);

    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: `Print job ${PRINT_JOB_ID} does not exist` } });
  });

  it('returns 409 CONFLICT for a job that is not printing and saves nothing', async () => {
    await addJob('READY_TO_SHIP');

    const res = await failPrint({ reason: 'The photo is printed blurry' }).expect(409);

    expect(res.body).toEqual({
      error: {
        code: 'CONFLICT',
        message: `Print job ${PRINT_JOB_ID} is READY_TO_SHIP, so it is not printing and cannot fail`,
      },
    });
    expect(await prisma.printException.count()).toBe(0);
  });

  it.each([
    ['without a reason', {}, 'reason: Invalid input: expected string, received undefined'],
    ['with an empty reason', { reason: '  ' }, 'reason: Too small: expected string to have >=1 characters'],
  ])('returns 400 VALIDATION_FAILED %s and leaves the job printing', async (_name, body, message) => {
    await addJob('PRINTING');

    const res = await failPrint(body).expect(400);

    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message } });
    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status).toBe('PRINTING');
  });

  it('returns 500 and does not crash when the database fails', async () => {
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));
    // Express logs the error of the default error handler
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await failPrint({ reason: 'The photo is printed blurry' }).expect(500);
  });
});

describe('GET /machine (US-PZ-09 AC3)', () => {
  it('returns WORKING when the printer never broke down', async () => {
    const res = await request(app).get('/machine').expect(200);

    expect(res.body).toEqual({ status: 'WORKING' });
  });

  it('returns BROKEN_DOWN with the reason and the expected repair after a breakdown', async () => {
    await breakDown({ reason: 'Print head of printer 2 broke down', delay_hours: 3 }).expect(202);

    const res = await request(app).get('/machine').expect(200);

    expect(res.body).toMatchObject({ status: 'BROKEN_DOWN', reason: 'Print head of printer 2 broke down' });
    const hours = (Date.parse(res.body.expected_repair_at) - Date.parse(res.body.broke_down_at)) / 3_600_000;
    expect(hours).toBe(3);
  });
});

describe('POST /machine/repair (US-PZ-09 AC3)', () => {
  it('returns 200 WORKING and the printer is working again', async () => {
    await breakDown({ reason: 'Printer 2 broke down', delay_hours: 24 }).expect(202);

    const res = await request(app).post('/machine/repair').expect(200);

    expect(res.body).toEqual({ status: 'WORKING' });
    expect((await request(app).get('/machine')).body).toEqual({ status: 'WORKING' });
  });

  it('keeps the new expected ready date of the breakdown, so the queue shows the new dates', async () => {
    await new PrintRequestConsumer(prisma).handle(printRequested());
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status: 'QUEUED' } });
    await breakDown({ reason: 'Printer 2 broke down', delay_hours: 24 }).expect(202);
    const delayed = (await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).expectedReadyDate;

    await request(app).post('/machine/repair').expect(200);

    expect((await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).expectedReadyDate).toEqual(delayed);
  });

  it('returns 409 CONFLICT when the printer is not broken down', async () => {
    const res = await request(app).post('/machine/repair').expect(409);

    expect(res.body).toEqual({
      error: { code: 'CONFLICT', message: 'The printer is not broken down, so there is no repair to confirm' },
    });
  });

  it('returns 409 for a second confirmation of the same repair', async () => {
    await breakDown({ reason: 'Printer 2 broke down', delay_hours: 24 }).expect(202);
    await request(app).post('/machine/repair').expect(200);

    await request(app).post('/machine/repair').expect(409);
  });
});
