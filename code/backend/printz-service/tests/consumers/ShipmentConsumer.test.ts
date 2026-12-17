/**
 * Tests for {@link ShipmentConsumer}: a print job is queued once DHL delivers its blanks.
 *
 * Uses a real, migrated SQLite test database, so the tests prove which print
 * jobs really change status in the PRINTZ database.
 *
 * @module tests/consumers/ShipmentConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrintJobStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { ShipmentConsumer } from '../../src/consumers/ShipmentConsumer.js';
import { consume } from '../../src/messaging/consume.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested, shipmentDelivered } from '../messaging/fixtures.js';

/** A second print job of the same order, e.g. a reprint, and a print job of another order. */
const SECOND_JOB_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';
const OTHER_ORDER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER_JOB_ID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';

let prisma: PrismaClient;
let consumer: ShipmentConsumer;

/** The delivery with some of its data fields changed. */
const deliveredWith = (data: Record<string, unknown>) => {
  const event = shipmentDelivered();
  return { ...event, data: { ...event.data, ...data } };
};

/** Saves a print job the way the warehouse's print.requested does; it waits for its blanks. */
const addPrintJob = async (printJobId = PRINT_JOB_ID, orderId = ORDER_ID) => {
  const event = printRequested();
  await new PrintRequestConsumer(prisma).handle({ ...event, correlation_id: orderId, data: { ...event.data, print_job_id: printJobId, order_id: orderId } });
};

const statusOf = async (printJobId = PRINT_JOB_ID) => (await prisma.printJob.findUniqueOrThrow({ where: { printJobId } })).status;

const setStatus = (status: PrintJobStatus, printJobId = PRINT_JOB_ID) =>
  prisma.printJob.update({ where: { printJobId }, data: { status } });

beforeAll(async () => {
  createTestDatabase('test-shipment-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new ShipmentConsumer(prisma);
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

describe('ShipmentConsumer with the blanks of an order', () => {
  it('queues the print job that waits for the blanks', async () => {
    await addPrintJob();

    await consumer.handle(shipmentDelivered());

    expect(await statusOf()).toBe('QUEUED');
  });

  it('queues every waiting print job of the order', async () => {
    await addPrintJob();
    await addPrintJob(SECOND_JOB_ID);

    await consumer.handle(shipmentDelivered());

    expect([await statusOf(), await statusOf(SECOND_JOB_ID)]).toEqual(['QUEUED', 'QUEUED']);
  });

  it('leaves the print jobs of other orders waiting', async () => {
    await addPrintJob();
    await addPrintJob(OTHER_JOB_ID, OTHER_ORDER_ID);

    await consumer.handle(shipmentDelivered());

    expect(await statusOf(OTHER_JOB_ID)).toBe('WAITING_FOR_BLANKS');
  });

  it('never moves a job of the order that is already further back to QUEUED', async () => {
    await addPrintJob();
    await setStatus('PRINTING');
    // A reprint of the same order, waiting for its own blanks
    await addPrintJob(SECOND_JOB_ID);

    await consumer.handle(shipmentDelivered());

    expect([await statusOf(), await statusOf(SECOND_JOB_ID)]).toEqual(['PRINTING', 'QUEUED']);
  });

  it('changes nothing for the same delivery a second time', async () => {
    await addPrintJob();
    await consumer.handle(shipmentDelivered());
    await setStatus('PRINTING');

    await expect(consumer.handle(shipmentDelivered())).resolves.toBeUndefined();

    expect(await statusOf()).toBe('PRINTING');
  });

  it('logs how many print jobs were queued', async () => {
    await addPrintJob();
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await consumer.handle(shipmentDelivered());

    expect(log).toHaveBeenCalledWith(`Blanks of order ${ORDER_ID} delivered (JVGL0612345678901234): 1 print job(s) queued`);
  });

  it('throws when the order has no print job yet, so the delivery is tried again', async () => {
    await expect(consumer.handle(shipmentDelivered())).rejects.toThrow(`Blanks of order ${ORDER_ID} delivered`);
  });
});

describe('ShipmentConsumer with other deliveries', () => {
  it.each(['SUPPLIER_TO_WAREHOUSE', 'PRINTZ_TO_CUSTOMER', 'CUSTOMER_TO_WAREHOUSE'])('ignores a delivery on leg %s', async (leg) => {
    await addPrintJob();

    await expect(consumer.handle(deliveredWith({ leg }))).resolves.toBeUndefined();

    expect(await statusOf()).toBe('WAITING_FOR_BLANKS');
  });

  it.each([
    ['without a reference_id', { reference_id: undefined }],
    ['with an unknown leg', { leg: 'PRINTZ_TO_MOON' }],
    ['without delivered_at', { delivered_at: undefined }],
  ])('logs and ignores a delivery %s', async (_name, data) => {
    await addPrintJob();
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(consumer.handle(deliveredWith(data))).resolves.toBeUndefined();

    expect(String(errorLog.mock.calls[0]?.[0])).toContain('Rejected delivery');
    expect(await statusOf()).toBe('WAITING_FOR_BLANKS');
  });
});

describe('ShipmentConsumer behind the queue', () => {
  const body = () => JSON.stringify(shipmentDelivered());
  let fake: ReturnType<typeof fakeChannel>;

  beforeEach(async () => {
    fake = fakeChannel();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // No wait before a requeue: the test delivers the redelivery itself
    await consume(fake.connection, 'printz.shipments', (msg) => consumer.handle(msg), 0);
  });

  it('acks the delivery after the print job is queued', async () => {
    await addPrintJob();
    const msg = message(body());

    await fake.deliver(msg);

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(await statusOf()).toBe('QUEUED');
  });

  it('requeues a delivery that arrives before its print order, and queues the job on the redelivery', async () => {
    // After a restart both queues are handled at the same time: the delivery comes first
    const first = message(body());
    await fake.deliver(first);
    await addPrintJob();
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.nack).toHaveBeenCalledWith(first, false, true);
    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await statusOf()).toBe('QUEUED');
  });
});
