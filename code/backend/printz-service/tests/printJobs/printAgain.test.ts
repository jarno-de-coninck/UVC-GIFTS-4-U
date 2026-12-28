/**
 * Tests for {@link printAgain} (US-PZ-10 AC3).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what is
 * written to the print job and that nothing else changes.
 *
 * @module tests/printJobs/printAgain
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { advancePrintJob } from '../../src/printJobs/advancePrintJob.js';
import { printAgain } from '../../src/printJobs/printAgain.js';
import { simulatePrintFailed } from '../../src/scenarios/printFailed.js';
import { PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const UNKNOWN_JOB_ID = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a';

let prisma: PrismaClient;

/** Saves a print job the way the warehouse's print.requested does, then gives it `status`. */
const addJob = async (status: PrintJobStatus) => {
  await new PrintRequestConsumer(prisma).handle(printRequested());
  await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
};

/** Saves a print job that failed the way the print-failed scenario does, with its exception and print.failed. */
const addFailedJob = async () => {
  await addJob('PRINTING');
  await simulatePrintFailed(prisma, PRINT_JOB_ID, { reason: 'The photo is printed blurry' });
};

const findJob = () => prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });

beforeAll(async () => {
  createTestDatabase('test-print-again');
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

describe('printAgain puts a failed job back in the queue (US-PZ-10 AC3)', () => {
  it('makes a FAILED job QUEUED and returns it with its items', async () => {
    await addFailedJob();

    const result = await printAgain(prisma, PRINT_JOB_ID);

    expect(result).toMatchObject({ outcome: 'QUEUED', job: { printJobId: PRINT_JOB_ID, status: 'QUEUED' } });
    expect(result.outcome === 'QUEUED' && result.job.items).toHaveLength(printRequested().data.items.length);
    expect((await findJob()).status).toBe('QUEUED');
  });

  it('keeps created_at, so the job keeps its place in the queue', async () => {
    await addFailedJob();
    const { createdAt } = await findJob();

    await printAgain(prisma, PRINT_JOB_ID);

    expect((await findJob()).createdAt).toEqual(createdAt);
  });

  it('keeps the print exception of the failed attempt', async () => {
    await addFailedJob();

    await printAgain(prisma, PRINT_JOB_ID);

    expect(await prisma.printException.count({ where: { printJobId: PRINT_JOB_ID } })).toBe(1);
  });

  it('writes no event, only the print.failed of the failed attempt stays', async () => {
    await addFailedJob();

    await printAgain(prisma, PRINT_JOB_ID);

    expect((await prisma.outboxEvent.findMany()).map((row) => row.eventType)).toEqual(['print.failed']);
  });

  it('lets the next advance start printing it again with a new print.started', async () => {
    await addFailedJob();
    await printAgain(prisma, PRINT_JOB_ID);

    const advanced = await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(advanced).toMatchObject({ outcome: 'ADVANCED', job: { status: 'PRINTING' } });
    expect(await prisma.outboxEvent.count({ where: { eventType: 'print.started' } })).toBe(1);
  });

  it('puts the job back only once when two requests come in at the same time', async () => {
    await addFailedJob();

    const results = await Promise.all([printAgain(prisma, PRINT_JOB_ID), printAgain(prisma, PRINT_JOB_ID)]);

    expect(results.map((result) => result.outcome).sort()).toEqual(['NOT_FAILED', 'QUEUED']);
    expect((await findJob()).status).toBe('QUEUED');
  });
});

describe('printAgain refuses a job that did not fail', () => {
  it('returns NOT_FOUND for an unknown job', async () => {
    expect(await printAgain(prisma, UNKNOWN_JOB_ID)).toEqual({ outcome: 'NOT_FOUND' });
  });

  it.each<PrintJobStatus>(['WAITING_FOR_BLANKS', 'QUEUED', 'PRINTING', 'PRINTED', 'READY_TO_SHIP'])(
    'returns NOT_FAILED for a %s job and changes nothing',
    async (status) => {
      await addJob(status);

      expect(await printAgain(prisma, PRINT_JOB_ID)).toEqual({ outcome: 'NOT_FAILED', status });
      expect((await findJob()).status).toBe(status);
    },
  );
});
