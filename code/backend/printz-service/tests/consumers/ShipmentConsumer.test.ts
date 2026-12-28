/**
 * Tests for {@link ShipmentConsumer}: a print job is queued once DHL delivers its blanks.
 *
 * Uses a real, migrated SQLite test database, so the tests prove which print
 * jobs really change status and which deliveries are saved in the PRINTZ database.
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
const ACTION_ID = 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f';
/** The tracking number of shipmentDelivered(), and of a second shipment, e.g. the blanks of a reprint. */
const TRACKING_NUMBER = 'JVGL0612345678901234';
const SECOND_TRACKING_NUMBER = 'JVGL0699999999999999';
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

/** Saves a reprint of the order the way the warehouse's print.requested does. */
const addReprint = async () => {
  const event = printRequested();
  await new PrintRequestConsumer(prisma).handle({ ...event, data: { ...event.data, print_job_id: SECOND_JOB_ID, is_reprint: true, action_id: ACTION_ID } });
};

const deliveryOf = (trackingNumber = TRACKING_NUMBER) => prisma.blanksDelivery.findUnique({ where: { trackingNumber } });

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
  await prisma.blanksDelivery.deleteMany();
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

  it('saves the delivery, linked to the job it queued', async () => {
    await addPrintJob();

    await consumer.handle(shipmentDelivered());

    expect(await deliveryOf()).toMatchObject({
      orderId: ORDER_ID,
      printJobId: PRINT_JOB_ID,
      deliveredAt: new Date(shipmentDelivered().data.delivered_at),
    });
  });

  it('queues one job per delivery: the oldest one that waits for blanks', async () => {
    await addPrintJob();
    await addPrintJob(SECOND_JOB_ID);

    await consumer.handle(shipmentDelivered());

    expect([await statusOf(), await statusOf(SECOND_JOB_ID)]).toEqual(['QUEUED', 'WAITING_FOR_BLANKS']);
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

  it('changes nothing for the same delivery a second time, even when another job of the order waits', async () => {
    await addPrintJob();
    await consumer.handle(shipmentDelivered());
    await setStatus('PRINTING');
    await addReprint();

    await expect(consumer.handle(shipmentDelivered())).resolves.toBeUndefined();

    expect([await statusOf(), await statusOf(SECOND_JOB_ID)]).toEqual(['PRINTING', 'WAITING_FOR_BLANKS']);
    expect(await prisma.blanksDelivery.count()).toBe(1);
  });

  it('logs which print job was queued', async () => {
    await addPrintJob();
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await consumer.handle(shipmentDelivered());

    expect(log).toHaveBeenCalledWith(`Blanks ${TRACKING_NUMBER} of order ${ORDER_ID} delivered: print job ${PRINT_JOB_ID} queued`);
  });
});

describe('ShipmentConsumer with blanks that arrive before their print order', () => {
  it('saves the delivery without a job and does not throw', async () => {
    await expect(consumer.handle(shipmentDelivered())).resolves.toBeUndefined();

    expect(await deliveryOf()).toMatchObject({ orderId: ORDER_ID, printJobId: null });
  });

  it('queues the job as soon as its print order arrives, however long that takes', async () => {
    await consumer.handle(shipmentDelivered());

    await addPrintJob();

    expect(await statusOf()).toBe('QUEUED');
    expect((await deliveryOf())?.printJobId).toBe(PRINT_JOB_ID);
  });

  it('queues a reprint whose blanks arrive before its print order, while the original job is further on', async () => {
    await addPrintJob();
    await consumer.handle(shipmentDelivered());
    await setStatus('READY_TO_SHIP');

    await consumer.handle({ ...shipmentDelivered(), data: { ...shipmentDelivered().data, tracking_number: SECOND_TRACKING_NUMBER } });
    await addReprint();

    expect([await statusOf(), await statusOf(SECOND_JOB_ID)]).toEqual(['READY_TO_SHIP', 'QUEUED']);
  });

  it('queues the job when the delivery and its print order are handled at the same time', async () => {
    await Promise.all([consumer.handle(shipmentDelivered()), addPrintJob()]);

    expect(await statusOf()).toBe('QUEUED');
    expect((await deliveryOf())?.printJobId).toBe(PRINT_JOB_ID);
  });

  it('logs that the delivery waits for its print order', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await consumer.handle(shipmentDelivered());

    expect(log).toHaveBeenCalledWith(`Blanks ${TRACKING_NUMBER} of order ${ORDER_ID} delivered before their print order: saved until it arrives`);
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

  it('acks a delivery that arrives before its print order instead of requeueing it', async () => {
    // After a restart both queues are handled at the same time: the delivery can come first
    const msg = message(body());

    await fake.deliver(msg);
    await addPrintJob();

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(fake.channel.nack).not.toHaveBeenCalled();
    expect(await statusOf()).toBe('QUEUED');
  });

  it('requeues the delivery when saving fails, and saves it once on the redelivery', async () => {
    await addPrintJob();
    // The database is briefly unavailable
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));

    const first = message(body());
    await fake.deliver(first);
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.nack).toHaveBeenCalledWith(first, false, true);
    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await statusOf()).toBe('QUEUED');
    expect(await prisma.blanksDelivery.count()).toBe(1);
  });
});
