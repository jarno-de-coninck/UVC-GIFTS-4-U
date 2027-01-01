/**
 * Tests that every change of a print job reaches the open print queue pages,
 * and that a refused or ignored request does not (US-PZ-08 AC3).
 *
 * Uses a real, migrated SQLite test database, so each write site is tested
 * the way it runs behind the queue and the API.
 *
 * @module tests/lib/liveNotifications
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { fakeConnection } from '../helpers/connection.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { subscribe } from '../../src/lib/live.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { ShipmentConsumer } from '../../src/consumers/ShipmentConsumer.js';
import { advancePrintJob } from '../../src/printJobs/advancePrintJob.js';
import { printAgain } from '../../src/printJobs/printAgain.js';
import { simulateMachineBreakdown } from '../../src/scenarios/machineBreakdown.js';
import { simulatePrintFailed } from '../../src/scenarios/printFailed.js';
import { PRINT_JOB_ID, printRequested, shipmentDelivered } from '../messaging/fixtures.js';

const CHANGED = 'data: print-jobs-changed\n\n';

let prisma: PrismaClient;
let page: ReturnType<typeof fakeConnection>;

/** Saves the print job of `printRequested()` the way the consumer does, then gives it `status`. */
const addJob = async (status?: PrintJobStatus) => {
  await new PrintRequestConsumer(prisma).handle(printRequested());
  if (status) await prisma.printJob.update({ where: { printJobId: PRINT_JOB_ID }, data: { status } });
};

/** Opens the print queue page after the setup, so it only hears what the test does. */
const openPage = () => {
  page = fakeConnection();
  subscribe(page.res);
};

beforeAll(async () => {
  createTestDatabase('test-live-notifications');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.printException.deleteMany();
  await prisma.blanksDelivery.deleteMany();
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  page?.close();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the print queue page hears every change of a print job', () => {
  it('when a new print order is saved', async () => {
    openPage();

    await addJob();

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });

  it('when the blanks arrive and the job is queued', async () => {
    await addJob();
    openPage();

    await new ShipmentConsumer(prisma).handle(shipmentDelivered());

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });

  it('when a job moves one step forward', async () => {
    await addJob('QUEUED');
    openPage();

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });

  it('when the machine breaks down and jobs get a new expected ready date', async () => {
    await addJob('QUEUED');
    openPage();

    await simulateMachineBreakdown(prisma, { reason: 'The print head is broken', delay_hours: 4 });

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });

  it('when a print fails', async () => {
    await addJob('PRINTING');
    openPage();

    await simulatePrintFailed(prisma, PRINT_JOB_ID, { reason: 'The photo is printed blurry' });

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });

  it('when a failed job goes back in the queue', async () => {
    await addJob('FAILED');
    openPage();

    await printAgain(prisma, PRINT_JOB_ID);

    expect(page.write).toHaveBeenCalledWith(CHANGED);
  });
});

describe('the print queue page hears nothing when nothing changed', () => {
  it('for a duplicate print order', async () => {
    await addJob();
    openPage();

    await addJob();

    expect(page.write).not.toHaveBeenCalled();
  });

  it('for blanks that arrive before their print order', async () => {
    openPage();

    await new ShipmentConsumer(prisma).handle(shipmentDelivered());

    expect(page.write).not.toHaveBeenCalled();
  });

  it('for an advance that is refused', async () => {
    await addJob('READY_TO_SHIP');
    openPage();

    await advancePrintJob(prisma, PRINT_JOB_ID);

    expect(page.write).not.toHaveBeenCalled();
  });

  it('for a machine breakdown with no job on the machine', async () => {
    await addJob('WAITING_FOR_BLANKS');
    openPage();

    await simulateMachineBreakdown(prisma, { reason: 'The print head is broken', delay_hours: 4 });

    expect(page.write).not.toHaveBeenCalled();
  });

  it('for a print failed of a job that is not printing', async () => {
    await addJob('QUEUED');
    openPage();

    await simulatePrintFailed(prisma, PRINT_JOB_ID, { reason: 'The photo is printed blurry' });

    expect(page.write).not.toHaveBeenCalled();
  });

  it('for print again of a job that did not fail', async () => {
    await addJob('QUEUED');
    openPage();

    await printAgain(prisma, PRINT_JOB_ID);

    expect(page.write).not.toHaveBeenCalled();
  });
});
