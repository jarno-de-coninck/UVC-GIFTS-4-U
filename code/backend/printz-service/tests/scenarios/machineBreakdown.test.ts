/**
 * Tests for {@link simulateMachineBreakdown} (US-PZ-09 AC1 + AC2).
 *
 * Uses a real, migrated SQLite test database, so the tests prove what is
 * written to the print jobs, the exceptions and the outbox, and what a failing
 * transaction rolls back.
 *
 * @module tests/scenarios/machineBreakdown
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase, failOutboxWrites } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { PrintzEvent } from '../../src/messaging/schemas.js';
import { simulateMachineBreakdown } from '../../src/scenarios/machineBreakdown.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const SECOND_JOB_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';
const OTHER_ORDER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER_JOB_ID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';

/** The required_ready_date of printRequested(), and the same date 24 hours later. */
const READY_DATE = new Date('2026-12-16T00:00:00Z');
const READY_DATE_PLUS_24H = new Date('2026-12-17T00:00:00Z');

const breakdown = { reason: 'Print head of printer 2 broke down', delay_hours: 24 };
const NOW = new Date('2026-12-15T09:00:00Z');

let prisma: PrismaClient;

/** Saves a print job the way the warehouse's print.requested does, then gives it `status`. */
const addJob = async (status: PrintJobStatus, printJobId = PRINT_JOB_ID, orderId = ORDER_ID) => {
  const event = printRequested();
  await new PrintRequestConsumer(prisma).handle({ ...event, correlation_id: orderId, data: { ...event.data, print_job_id: printJobId, order_id: orderId } });
  await prisma.printJob.update({ where: { printJobId }, data: { status } });
};

const findJob = (printJobId = PRINT_JOB_ID) => prisma.printJob.findUniqueOrThrow({ where: { printJobId } });

/** Every print.delayed in the outbox, as it will be published. */
const delayedEvents = async () =>
  (await prisma.outboxEvent.findMany({ where: { eventType: 'print.delayed' } })).map((row) => JSON.parse(row.payload));

beforeAll(async () => {
  createTestDatabase('test-machine-breakdown');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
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

describe('simulateMachineBreakdown saves the breakdown (US-PZ-09 AC1)', () => {
  it('saves a print exception with the reason for a queued job', async () => {
    await addJob('QUEUED');

    await simulateMachineBreakdown(prisma, breakdown, NOW);

    expect(await prisma.printException.findMany()).toEqual([
      expect.objectContaining({
        printJobId: PRINT_JOB_ID,
        exceptionType: 'MACHINE_BREAKDOWN',
        problemDimension: 'TIME',
        reason: 'Print head of printer 2 broke down',
        revisedReadyDate: READY_DATE_PLUS_24H,
        createdAt: NOW,
      }),
    ]);
  });

  it('gives the job its new expected ready date', async () => {
    await addJob('PRINTING');

    await simulateMachineBreakdown(prisma, breakdown, NOW);

    expect((await findJob()).expectedReadyDate).toEqual(READY_DATE_PLUS_24H);
  });

  it.each<PrintJobStatus>(['WAITING_FOR_BLANKS', 'PRINTED', 'READY_TO_SHIP'])(
    'leaves a job that is %s alone: it is not on the machine',
    async (status) => {
      await addJob(status);

      const result = await simulateMachineBreakdown(prisma, breakdown, NOW);

      expect(result).toEqual({ affected_order_ids: [] });
      expect((await findJob()).expectedReadyDate).toEqual(READY_DATE);
      expect(await prisma.printException.count()).toBe(0);
      expect(await prisma.outboxEvent.count()).toBe(0);
    },
  );
});

describe('simulateMachineBreakdown stops the printer until the repair (US-PZ-09 AC3)', () => {
  it('saves the breakdown with its reason, repair time and moment, not repaired yet', async () => {
    await simulateMachineBreakdown(prisma, breakdown, NOW);

    expect(await prisma.machineBreakdown.findMany()).toEqual([
      expect.objectContaining({ reason: breakdown.reason, delayHours: 24, brokeDownAt: NOW, repairedAt: null }),
    ]);
  });
});

describe('simulateMachineBreakdown publishes a delay per job (US-PZ-09 AC2)', () => {
  it('writes one print.delayed per affected job that matches the event contract', async () => {
    await addJob('QUEUED');
    await addJob('PRINTING', SECOND_JOB_ID);

    await simulateMachineBreakdown(prisma, breakdown, NOW);

    const events = await delayedEvents();
    expect(events.map((event) => event.data.print_job_id).sort()).toEqual([PRINT_JOB_ID, SECOND_JOB_ID].sort());
    for (const event of events) expect(PrintzEvent.safeParse(event).success).toBe(true);
  });

  it('sends the order, the reason and the new expected ready date', async () => {
    await addJob('QUEUED');

    await simulateMachineBreakdown(prisma, breakdown, NOW);

    const [event] = await delayedEvents();
    expect(event).toMatchObject({
      producer: 'PRINTZ',
      correlation_id: ORDER_ID,
      occurred_at: NOW.toISOString(),
      data: {
        order_id: ORDER_ID,
        is_reprint: false,
        exception: {
          exception_type: 'MACHINE_BREAKDOWN',
          problem_dimension: 'TIME',
          reason: 'Print head of printer 2 broke down',
          revised_date: READY_DATE_PLUS_24H.toISOString(),
        },
      },
    });
  });

  it('returns every affected order once', async () => {
    await addJob('QUEUED');
    await addJob('PRINTING', SECOND_JOB_ID);
    await addJob('QUEUED', OTHER_JOB_ID, OTHER_ORDER_ID);

    const result = await simulateMachineBreakdown(prisma, breakdown, NOW);

    expect(result.affected_order_ids.sort()).toEqual([ORDER_ID, OTHER_ORDER_ID].sort());
  });

  it('saves nothing when writing a print.delayed fails: no exception, no new date and no event', async () => {
    await addJob('QUEUED');
    await addJob('QUEUED', SECOND_JOB_ID);
    const restore = await failOutboxWrites(prisma, 'print.delayed');

    try {
      await expect(simulateMachineBreakdown(prisma, breakdown, NOW)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect(await prisma.printException.count()).toBe(0);
    expect(await prisma.machineBreakdown.count()).toBe(0);
    expect((await findJob()).expectedReadyDate).toEqual(READY_DATE);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});
