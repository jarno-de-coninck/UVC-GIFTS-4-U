/**
 * Supertest tests for the scenario endpoints (US-PZ-09).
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
import type { PrismaClient } from '../../src/generated/prisma/client.js';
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
