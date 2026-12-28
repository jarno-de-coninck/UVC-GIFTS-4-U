/**
 * Tests for the print queue order (US-PZ-04 AC1 + AC2 + AC3).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the order in
 * which the PRINTZ database returns the jobs.
 *
 * @module tests/printJobs/printQueue
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { findPrintJob, listPrintQueue } from '../../src/printJobs/printQueue.js';
import { PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

let prisma: PrismaClient;

/**
 * Saves a print job the way the warehouse's print.requested does, as B2B or B2C,
 * that arrived `minute` minutes after 9:00, and gives it `status`.
 */
const addJob = async (printJobId: string, { b2b = false, minute = 0, status = 'QUEUED' as PrintJobStatus } = {}) => {
  const event = printRequested();
  await new PrintRequestConsumer(prisma).handle({ ...event, data: { ...event.data, print_job_id: printJobId, is_priority: b2b } });
  await prisma.printJob.update({
    where: { printJobId },
    data: { status, createdAt: new Date(Date.UTC(2026, 11, 15, 9, minute)) },
  });
};

/** The first page, big enough for every job of these tests. */
const FIRST_PAGE = { page: 1, page_size: 25 };

/** The jobs on the first page of the print queue. */
const queue = async () => (await listPrintQueue(prisma, FIRST_PAGE)).data;

/** The ids of the print queue, in its order. */
const queueIds = async () => (await queue()).map((job) => job.printJobId);

/** Readable print job ids: the uuid only differs in its last part. */
const id = (name: string) => `00000000-0000-4000-8000-${name.padStart(12, '0')}`;

beforeAll(async () => {
  createTestDatabase('test-print-queue');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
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

describe('listPrintQueue (US-PZ-04)', () => {
  it('places a B2B job that arrives later before all B2C jobs (AC1)', async () => {
    await addJob(id('b2c1'), { minute: 0 });
    await addJob(id('b2c2'), { minute: 1 });
    await addJob(id('b2b1'), { b2b: true, minute: 2 });

    expect(await queueIds()).toEqual([id('b2b1'), id('b2c1'), id('b2c2')]);
  });

  it('keeps B2B jobs and B2C jobs each in their order of arrival (AC2)', async () => {
    await addJob(id('b2b2'), { b2b: true, minute: 3 });
    await addJob(id('b2c2'), { minute: 2 });
    await addJob(id('b2b1'), { b2b: true, minute: 1 });
    await addJob(id('b2c1'), { minute: 0 });

    expect(await queueIds()).toEqual([id('b2b1'), id('b2b2'), id('b2c1'), id('b2c2')]);
  });

  it('makes the first B2B job the next one to print when there is one (AC3)', async () => {
    await addJob(id('b2c1'), { minute: 0 });
    await addJob(id('b2b1'), { b2b: true, minute: 1, status: 'PRINTED' });
    await addJob(id('b2b2'), { b2b: true, minute: 2 });

    const next = (await queue()).find((job) => job.status === 'QUEUED');

    expect(next?.printJobId).toBe(id('b2b2'));
  });

  it('lists jobs in every status, so the queue page can show them', async () => {
    const statuses: PrintJobStatus[] = ['WAITING_FOR_BLANKS', 'QUEUED', 'PRINTING', 'PRINTED', 'READY_TO_SHIP'];
    for (const [minute, status] of statuses.entries()) await addJob(id(`${minute + 1}`), { minute, status });

    expect((await queue()).map((job) => job.status)).toEqual(statuses);
  });

  it('returns every job with its order lines', async () => {
    await addJob(PRINT_JOB_ID);

    const [job] = await queue();

    expect(job?.items).toHaveLength(printRequested().data.items.length);
  });

  it('returns an empty queue when there are no print jobs', async () => {
    expect(await listPrintQueue(prisma, FIRST_PAGE)).toEqual({ data: [], page: 1, page_size: 25, total: 0 });
  });
});

describe('listPrintQueue pages', () => {
  beforeEach(async () => {
    await addJob(id('b2c1'), { minute: 0 });
    await addJob(id('b2c2'), { minute: 1 });
    await addJob(id('b2b1'), { b2b: true, minute: 2 });
  });

  it('returns only the jobs of the page that is asked for, in queue order', async () => {
    const page = await listPrintQueue(prisma, { page: 2, page_size: 2 });

    expect(page.data.map((job) => job.printJobId)).toEqual([id('b2c2')]);
  });

  it('returns the page, the page size and the number of jobs in the whole queue', async () => {
    expect(await listPrintQueue(prisma, { page: 1, page_size: 2 })).toMatchObject({ page: 1, page_size: 2, total: 3 });
  });

  it('returns no jobs for a page after the last one', async () => {
    expect(await listPrintQueue(prisma, { page: 3, page_size: 2 })).toMatchObject({ data: [], total: 3 });
  });
});

describe('findPrintJob', () => {
  it('returns the print job with its order lines', async () => {
    await addJob(PRINT_JOB_ID);

    expect(await findPrintJob(prisma, PRINT_JOB_ID)).toMatchObject({ printJobId: PRINT_JOB_ID, items: expect.any(Array) });
  });

  it('returns null for a print job that does not exist', async () => {
    expect(await findPrintJob(prisma, id('unknown'))).toBeNull();
  });
});
