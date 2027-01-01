/**
 * Tests for {@link advancePrintJob} (US-PZ-02 AC1-AC4, US-PZ-03 AC1-AC3, US-PZ-09 AC3, US-PZ-13 AC1).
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

/** The print.ready_to_ship in the outbox. */
const readyEventOf = async () =>
  JSON.parse((await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'print.ready_to_ship' } })).payload);

const findStatus = async () => (await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } })).status;

beforeAll(async () => {
  createTestDatabase('test-advance-print-job');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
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

describe('advancePrintJob on a printed job (US-PZ-02 AC3)', () => {
  /** The print.ready_to_ship in the outbox, as it will be published. */
  const readyEvent = async () => JSON.parse((await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'print.ready_to_ship' } })).payload);

  it('sets the status to READY_TO_SHIP and keeps completed_at', async () => {
    await addPrintJob('PRINTED');
    const completedAt = new Date('2026-12-16T10:00:00Z');
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { completedAt } });

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const job = await prisma.printJob.findUniqueOrThrow({ where: { printJobId: PRINT_JOB_ID } });
    expect(job).toMatchObject({ status: 'READY_TO_SHIP', completedAt });
  });

  it('writes exactly one print.ready_to_ship to the outbox that matches the event contract', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const rows = await prisma.outboxEvent.findMany({ where: { eventType: 'print.ready_to_ship' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ correlationId: ORDER_ID, publishedAt: null });
    const event = JSON.parse(rows[0]!.payload);
    expect(PrintzEvent.safeParse(event).success).toBe(true);
    expect(event.data).toMatchObject({ print_job_id: PRINT_JOB_ID, order_id: ORDER_ID, is_reprint: false });
  });

  it('sends the parcel of all items together: 2 mugs and 1 T-shirt M', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    // 2 × 0.35 kg + 0.17 kg and 2 × 1200 cm³ + 1700 cm³
    expect((await readyEvent()).data.parcel).toEqual({ weight_kg: 0.87, volume_cm3: 4100 });
  });

  it('uses the same moment for ready_at and the event', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const event = await readyEvent();
    expect(event.data.ready_at).toBe(event.occurred_at);
  });

  it('throws and changes nothing for an item whose SKU has no known weight', async () => {
    await addPrintJob('PRINTED');
    await prisma.printJobItem.updateMany({ where: { sku: 'TSH-BLK-M-001' }, data: { sku: 'UNKNOWN-SKU' } });

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).rejects.toThrow('No weight and volume known for SKU UNKNOWN-SKU');

    expect(await findStatus()).toBe('PRINTED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('leaves the job PRINTED when writing print.ready_to_ship to the outbox fails (US-PZ-13 AC1)', async () => {
    await addPrintJob('PRINTED');
    const restore = await failOutboxWrites(prisma, 'print.ready_to_ship');

    try {
      await expect(advancePrintJob(prisma, PRINT_JOB_ID)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect(await findStatus()).toBe('PRINTED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('advancePrintJob asks DHL for transport when a job is ready to ship (US-PZ-03 AC1 + AC3)', () => {
  /** The transport.requested in the outbox, as it will be published. */
  const transportRequest = async () =>
    JSON.parse((await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'transport.requested' } })).payload);

  it('writes exactly one transport.requested next to print.ready_to_ship, matching the event contract', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const rows = await prisma.outboxEvent.findMany();
    expect(rows.map((row) => row.eventType).sort()).toEqual(['print.ready_to_ship', 'transport.requested']);
    const event = await transportRequest();
    expect(PrintzEvent.safeParse(event).success).toBe(true);
    expect(event).toMatchObject({ producer: 'PRINTZ', correlation_id: ORDER_ID });
  });

  it('asks for the parcel of the job from PRINTZ to the customer of the order (AC1)', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect((await transportRequest()).data).toMatchObject({
      leg: 'PRINTZ_TO_CUSTOMER',
      reference_type: 'ORDER',
      reference_id: ORDER_ID,
      origin: { street: 'Drukkerijweg 8', postal_code: '4332 AA', city: 'Middelburg', country: 'NL' },
      destination: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
      parcel: { weight_kg: 0.87, volume_cm3: 4100 },
    });
  });

  it('asks for a pickup at the moment the job was packed', async () => {
    await addPrintJob('PRINTED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    const ready = await readyEventOf();
    expect((await transportRequest()).data.requested_pickup_date).toBe(ready.data.ready_at);
  });

  it.each([
    [true, 'a B2B priority order (AC3)'],
    [false, 'a normal order'],
  ])('sets is_priority %s for %s', async (isPriority) => {
    await addPrintJob('PRINTED');
    await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { isPriority } });

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect((await transportRequest()).data.is_priority).toBe(isPriority);
  });

  it('writes no transport.requested for the other steps', async () => {
    await addPrintJob();

    await advancePrintJob(prisma, PRINT_JOB_ID);
    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await prisma.outboxEvent.count({ where: { eventType: 'transport.requested' } })).toBe(0);
  });

  it('writes neither event and leaves the job PRINTED when writing transport.requested fails (US-PZ-13 AC1)', async () => {
    await addPrintJob('PRINTED');
    const restore = await failOutboxWrites(prisma, 'transport.requested');

    try {
      await expect(advancePrintJob(prisma, PRINT_JOB_ID)).rejects.toThrow('outboxEvent.create()');
    } finally {
      await restore();
    }

    expect(await findStatus()).toBe('PRINTED');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('advancePrintJob with several print jobs of one order (US-PZ-03 AC2)', () => {
  const SECOND_JOB_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';
  const REPRINT_JOB_ID = '6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c';
  const OTHER_ORDER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

  /** Saves another print job like the one of printRequested(), with its own id, order and reprint flag, then gives it `status`. */
  const addJob = async (printJobId: string, status: PrintJobStatus, { orderId = ORDER_ID, isReprint = false } = {}) => {
    const event = printRequested();
    const data = { ...event.data, print_job_id: printJobId, order_id: orderId, is_reprint: isReprint, ...(isReprint && { action_id: '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e' }) };
    await new PrintRequestConsumer(prisma).handle({ ...event, correlation_id: orderId, data });
    await prisma.printJob.update({ where: { printJobId }, data: { status } });
  };

  /** The data of every transport.requested in the outbox. */
  const transportRequests = async () =>
    (await prisma.outboxEvent.findMany({ where: { eventType: 'transport.requested' } })).map((row) => JSON.parse(row.payload).data);

  it('asks for no transport while another job of the order is not ready yet', async () => {
    await addPrintJob('PRINTED');
    await addJob(SECOND_JOB_ID, 'PRINTING');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await findStatus()).toBe('READY_TO_SHIP');
    expect(await transportRequests()).toEqual([]);
    // The print event itself is still sent: the Control Tower sees the job is ready
    expect(await prisma.outboxEvent.count({ where: { eventType: 'print.ready_to_ship' } })).toBe(1);
  });

  it('also waits for a job of the order that still waits for its blanks', async () => {
    await addPrintJob('PRINTED');
    await addJob(SECOND_JOB_ID, 'WAITING_FOR_BLANKS');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await transportRequests()).toEqual([]);
  });

  it('also waits for a job of the order that failed, until it is printed again (US-PZ-10)', async () => {
    await addPrintJob('PRINTED');
    await addJob(SECOND_JOB_ID, 'FAILED');

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await transportRequests()).toEqual([]);
  });

  it('asks for one transport with the parcel of all jobs of the order when the last one is ready', async () => {
    await addPrintJob('READY_TO_SHIP');
    await addJob(SECOND_JOB_ID, 'PRINTED');

    await advancePrintJob(prisma, SECOND_JOB_ID);

    // Each job has 2 mugs and 1 T-shirt M: 2 × 0.87 kg and 2 × 4100 cm³
    expect(await transportRequests()).toEqual([expect.objectContaining({ reference_id: ORDER_ID, parcel: { weight_kg: 1.74, volume_cm3: 8200 } })]);
  });

  it('does not wait for or count the jobs of another order', async () => {
    await addPrintJob('PRINTED');
    await addJob(SECOND_JOB_ID, 'PRINTING', { orderId: OTHER_ORDER_ID });

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await transportRequests()).toEqual([expect.objectContaining({ parcel: { weight_kg: 0.87, volume_cm3: 4100 } })]);
  });

  it('ships a reprint on its own, with only its own parcel', async () => {
    // The original job was shipped before; the reprint is made later
    await addPrintJob('READY_TO_SHIP');
    await addJob(REPRINT_JOB_ID, 'PRINTED', { isReprint: true });

    await advancePrintJob(prisma, REPRINT_JOB_ID);

    expect(await transportRequests()).toEqual([expect.objectContaining({ reference_id: ORDER_ID, parcel: { weight_kg: 0.87, volume_cm3: 4100 } })]);
  });

  it('does not let a reprint that is not ready yet hold back the original jobs', async () => {
    await addPrintJob('PRINTED');
    await addJob(REPRINT_JOB_ID, 'PRINTING', { isReprint: true });

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(await transportRequests()).toHaveLength(1);
  });

  it('asks for exactly one transport when the last two jobs of the order become ready at the same moment', async () => {
    await addPrintJob('PRINTED');
    await addJob(SECOND_JOB_ID, 'PRINTED');

    await Promise.all([advancePrintJob(prisma, PRINT_JOB_ID), advancePrintJob(prisma, SECOND_JOB_ID)]);

    expect(await transportRequests()).toEqual([expect.objectContaining({ parcel: { weight_kg: 1.74, volume_cm3: 8200 } })]);
  });
});

describe('advancePrintJob with two requests at the same time (US-PZ-02 AC4)', () => {
  it('moves the job only one step and writes only one event', async () => {
    await addPrintJob();

    // Both read QUEUED before either one saves, as two clicks on the button at once
    const results = await Promise.all([advancePrintJob(prisma, PRINT_JOB_ID), advancePrintJob(prisma, PRINT_JOB_ID)]);

    expect(results.map((result) => result.outcome).sort()).toEqual(['ADVANCED', 'CANNOT_ADVANCE']);
    expect(results).toContainEqual({ outcome: 'CANNOT_ADVANCE', status: 'PRINTING' });
    expect(await findStatus()).toBe('PRINTING');
    expect((await prisma.outboxEvent.findMany()).map((row) => row.eventType)).toEqual(['print.started']);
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

describe('advancePrintJob when the job cannot be advanced', () => {
  it('returns NOT_FOUND and writes nothing for an unknown job', async () => {
    await expect(advancePrintJob(prisma, UNKNOWN_ID)).resolves.toEqual({ outcome: 'NOT_FOUND' });

    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  // Still waiting for its blanks, or already at the last step
  it.each(['WAITING_FOR_BLANKS', 'READY_TO_SHIP'] as const)('returns CANNOT_ADVANCE and changes nothing for a job that is %s', async (status) => {
    await addPrintJob(status);

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).resolves.toEqual({ outcome: 'CANNOT_ADVANCE', status });

    expect(await findStatus()).toBe(status);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('advancePrintJob while the printer is broken down (US-PZ-09 AC3)', () => {
  const breakDown = () =>
    prisma.machineBreakdown.create({ data: { reason: 'Printer 2 broke down', delayHours: 24, brokeDownAt: new Date() } });

  // Starting and finishing a print need the printer
  it.each(['QUEUED', 'PRINTING'] as const)('returns MACHINE_BROKEN_DOWN and changes nothing for a job that is %s', async (status) => {
    await addPrintJob(status);
    await breakDown();

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).resolves.toEqual({ outcome: 'MACHINE_BROKEN_DOWN' });

    expect(await findStatus()).toBe(status);
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('still packs a printed job, as that does not need the printer', async () => {
    await addPrintJob('PRINTED');
    await breakDown();

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).resolves.toMatchObject({ outcome: 'ADVANCED' });

    expect(await findStatus()).toBe('READY_TO_SHIP');
  });

  it('prints again once the repair is confirmed', async () => {
    await addPrintJob();
    await breakDown();
    await prisma.machineBreakdown.updateMany({ data: { repairedAt: new Date() } });

    await expect(advancePrintJob(prisma, PRINT_JOB_ID)).resolves.toMatchObject({ outcome: 'ADVANCED' });

    expect(await findStatus()).toBe('PRINTING');
  });
});
