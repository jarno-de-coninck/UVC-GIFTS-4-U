/**
 * Tests for {@link simulatePrintFailed} (US-PZ-10 AC1 + AC2).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what is
 * written to the print job, the exceptions and the outbox, and what a failing
 * transaction rolls back.
 *
 * @module tests/scenarios/printFailed
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, failOutboxWrites } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { PrintzEvent } from '../../src/messaging/schemas.js';
import { simulatePrintFailed } from '../../src/scenarios/printFailed.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const UNKNOWN_JOB_ID = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a';
const failure = { reason: 'The photo is printed blurry' };
const NOW = new Date('2026-12-15T09:00:00Z');

let prisma: PrismaClient;

/** Saves a print job the way the warehouse's print.requested does, then gives it `status`. */
const addJob = async (status: PrintJobStatus) => {
  await new PrintRequestConsumer(prisma).handle(printRequested());
  await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
};

const findJob = () => prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });

/** Every print.failed in the outbox, as it will be published. */
const failedEvents = async () =>
  (await prisma.outboxEvent.findMany({ where: { eventType: 'print.failed' } })).map((row) => JSON.parse(row.payload));

beforeAll(async () => {
  createTestDatabase('test-print-failed');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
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

describe('simulatePrintFailed saves the failed print (US-PZ-10 AC1)', () => {
  it('makes a printing job FAILED and returns its order', async () => {
    await addJob('PRINTING');

    const result = await simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW);

    expect(result).toEqual({ outcome: 'FAILED', result: { affected_order_ids: [ORDER_ID] } });
    expect((await findJob()).status).toBe('FAILED');
  });

  it('saves a PRINT_FAILED exception with the reason and no new date', async () => {
    await addJob('PRINTING');

    await simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW);

    expect(await prisma.printException.findMany()).toEqual([
      expect.objectContaining({
        printJobId: PRINT_JOB_ID,
        exceptionType: 'PRINT_FAILED',
        problemDimension: 'QUALITY',
        reason: 'The photo is printed blurry',
        revisedReadyDate: null,
        createdAt: NOW,
      }),
    ]);
  });

  it.each<PrintJobStatus>(['WAITING_FOR_BLANKS', 'QUEUED', 'PRINTED', 'READY_TO_SHIP', 'FAILED'])(
    'refuses a job that is %s and saves nothing: it is not printing',
    async (status) => {
      await addJob(status);

      const result = await simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW);

      expect(result).toEqual({ outcome: 'NOT_PRINTING', status });
      expect((await findJob()).status).toBe(status);
      expect(await prisma.printException.count()).toBe(0);
      expect(await prisma.outboxEvent.count()).toBe(0);
    },
  );

  it('returns NOT_FOUND for a job that does not exist', async () => {
    expect(await simulatePrintFailed(prisma, UNKNOWN_JOB_ID, failure, NOW)).toEqual({ outcome: 'NOT_FOUND' });
  });

  it('fails the job only once when two requests fail it at the same time', async () => {
    await addJob('PRINTING');

    const results = await Promise.all([
      simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW),
      simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW),
    ]);

    expect(results.map((result) => result.outcome).sort()).toEqual(['FAILED', 'NOT_PRINTING']);
    expect(await prisma.printException.count()).toBe(1);
    expect(await failedEvents()).toHaveLength(1);
  });
});

describe('simulatePrintFailed publishes print.failed (US-PZ-10 AC2)', () => {
  it('writes a print.failed that matches the event contract', async () => {
    await addJob('PRINTING');

    await simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW);

    const events = await failedEvents();
    expect(events).toHaveLength(1);
    expect(PrintzEvent.safeParse(events[0]).success).toBe(true);
  });

  it('sends the order, the reason and PRINTZ as the responsible partner', async () => {
    await addJob('PRINTING');

    await simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW);

    const [event] = await failedEvents();
    expect(event).toMatchObject({
      producer: 'PRINTZ',
      correlation_id: ORDER_ID,
      occurred_at: NOW.toISOString(),
      data: {
        print_job_id: PRINT_JOB_ID,
        order_id: ORDER_ID,
        is_reprint: false,
        exception: { exception_type: 'PRINT_FAILED', problem_dimension: 'QUALITY', reason: 'The photo is printed blurry' },
      },
    });
    expect(event.data.exception).not.toHaveProperty('revised_date');
  });

  it('saves nothing when writing the print.failed fails: the job keeps printing', async () => {
    await addJob('PRINTING');
    const restore = await failOutboxWrites(prisma, 'print.failed');

    try {
      await expect(simulatePrintFailed(prisma, PRINT_JOB_ID, failure, NOW)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect((await findJob()).status).toBe('PRINTING');
    expect(await prisma.printException.count()).toBe(0);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});
