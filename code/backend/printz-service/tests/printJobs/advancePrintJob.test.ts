/**
 * Tests for {@link advancePrintJob} (US-PZ-02 AC1 + AC2, US-PZ-13 AC1).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what is
 * written to the print job and the outbox, and what a failing transaction
 * rolls back.
 *
 * @module tests/printJobs/advancePrintJob
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, failOutboxWrites } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { PrintzEvent } from '../../src/messaging/schemas.js';
import { advancePrintJob } from '../../src/printJobs/advancePrintJob.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

let prisma: PrismaClient;

/** Saves the print job of `printRequested()` the way the consumer does, then gives it `status`. */
const addPrintJob = async (status: PrintJobStatus = 'QUEUED') => {
  await new PrintRequestConsumer(prisma).handle(printRequested());
  await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
};

const findStatus = async () => (await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status;

beforeAll(async () => {
  createTestDatabase('test-advance-print-job');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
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

describe('advancePrintJob on a queued job (US-PZ-02 AC1)', () => {
  it('sets the status to PRINTING', async () => {
    await addPrintJob();

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await findStatus()).toBe('PRINTING');
  });

  it('returns the job with its items', async () => {
    await addPrintJob();

    const result = await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(result.outcome).toBe('ADVANCED');
    if (result.outcome !== 'ADVANCED') return;
    expect(result.job).toMatchObject({ printJobId: PRINT_JOB_ID, status: 'PRINTING' });
    expect(result.job.items).toHaveLength(2);
  });

  it('writes exactly one print.started to the outbox that matches the event contract', async () => {
    await addPrintJob();

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventType: 'print.started', correlationId: ORDER_ID, publishedAt: null });
    const event = JSON.parse(rows[0]!.payload);
    expect(PrintzEvent.safeParse(event).success).toBe(true);
    expect(event).toMatchObject({
      event_id: rows[0]!.eventId,
      producer: 'PRINTZ',
      correlation_id: ORDER_ID,
      data: {
        print_job_id: PRINT_JOB_ID,
        order_id: ORDER_ID,
        is_reprint: false,
        // The required_ready_date of the print order
        expected_ready_date: '2026-12-16T00:00:00.000Z',
      },
    });
  });

  it('writes a new print.started with its own event_id for every job', async () => {
    await addPrintJob();
    await advancePrintJob(prisma, PRINT_JOB_ID);
    const first = await prisma.outboxEvent.findFirstOrThrow();
    await prisma.outboxEvent.deleteMany();
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status: 'QUEUED' } });

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect((await prisma.outboxEvent.findFirstOrThrow()).eventId).not.toBe(first.eventId);
  });
});

describe('advancePrintJob on a printing job (US-PZ-02 AC2)', () => {
  it('sets the status to PRINTED and fills completed_at', async () => {
    await addPrintJob('PRINTING');
    const before = Date.now();

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const job = await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });
    expect(job.status).toBe('PRINTED');
    expect(job.completedAt?.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('writes exactly one print.completed to the outbox that matches the event contract', async () => {
    await addPrintJob('PRINTING');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventType: 'print.completed', correlationId: ORDER_ID, publishedAt: null });
    const event = JSON.parse(rows[0]!.payload);
    expect(PrintzEvent.safeParse(event).success).toBe(true);
    expect(event.data).toMatchObject({ print_job_id: PRINT_JOB_ID, order_id: ORDER_ID, is_reprint: false });
  });

  it('counts every printed product of the job: 2 mugs and 1 T-shirt are 3', async () => {
    await addPrintJob('PRINTING');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const event = JSON.parse((await prisma.outboxEvent.findFirstOrThrow()).payload);
    expect(event.data.quantity_printed).toBe(3);
  });

  it('uses the same moment for completed_at and the event', async () => {
    await addPrintJob('PRINTING');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const job = await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });
    const event = JSON.parse((await prisma.outboxEvent.findFirstOrThrow()).payload);
    expect(event.occurred_at).toBe(job.completedAt?.toISOString());
  });

  it('leaves the job PRINTING without completed_at when writing print.completed to the outbox fails (US-PZ-13 AC1)', async () => {
    await addPrintJob('PRINTING');
    const restore = await failOutboxWrites(prisma, 'print.completed');

    try {
      await expect(advancePrintJob(prisma, PRINT_JOB_ID)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    const job = await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });
    expect(job).toMatchObject({ status: 'PRINTING', completedAt: null });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('advancePrintJob in one transaction with the outbox (US-PZ-13 AC1)', () => {
  it('leaves the job QUEUED when writing print.started to the outbox fails', async () => {
    await addPrintJob();
    const restore = await failOutboxWrites(prisma, 'print.started');

    try {
      // Prisma replaces the trigger's message with its own, but names the call that failed
      await expect(advancePrintJob(prisma, PRINT_JOB_ID)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect(await findStatus()).toBe('QUEUED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('advancePrintJob when the job cannot be started', () => {
  it('returns NOT_FOUND and writes nothing for an unknown job', async () => {
    await expect(advancePrintJob(prisma, UNKNOWN_ID)).resolves.toEqual({ outcome: 'NOT_FOUND' });

    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('returns CANNOT_ADVANCE and changes nothing for a job that is still waiting for blanks', async () => {
    await addPrintJob('WAITING_FOR_BLANKS');

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).resolves.toEqual({ outcome: 'CANNOT_ADVANCE', status: 'WAITING_FOR_BLANKS' });

    expect(await findStatus()).toBe('WAITING_FOR_BLANKS');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});
