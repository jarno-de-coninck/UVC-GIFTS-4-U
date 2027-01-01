/**
 * Tests for {@link PrintRequestConsumer} (US-PZ-01 AC1 + AC2 + AC3, US-PZ-05 AC3, US-PZ-06 AC2).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the print
 * job really ends up in the PRINTZ database.
 *
 * @module tests/consumers/PrintRequestConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { consume } from '../../src/messaging/consume.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';
import { EVENT_ID, ORDER_ID, PRINT_JOB_ID, printRequested, shipmentDelivered } from '../messaging/fixtures.js';
import { ShipmentConsumer } from '../../src/consumers/ShipmentConsumer.js';
import { PrintzEvent } from '../../src/messaging/schemas.js';
import { startOfUtcDay } from '../../src/capacity/dailyCapacity.js';

const ACTION_ID = 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f';
/** A reprint of the order of printRequested(). */
const REPRINT_JOB_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';

let prisma: PrismaClient;
let consumer: PrintRequestConsumer;

/** The valid print order with some of its data fields changed. */
const withData = (data: Record<string, unknown>) => {
  const event = printRequested();
  return { ...event, data: { ...event.data, ...data } };
};

/** The print job with its order lines, sorted by SKU so the order is fixed. */
const findPrintJob = (printJobId = PRINT_JOB_ID) =>
  prisma.printJob.findUnique({ where: { printJobId }, include: { items: { orderBy: { sku: 'asc' } } } });

beforeAll(async () => {
  createTestDatabase('test-print-request-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new PrintRequestConsumer(prisma);
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.blanksDelivery.deleteMany();
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  await prisma.dailyCapacity.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrintRequestConsumer (US-PZ-01 AC1)', () => {
  it('saves a print order from the warehouse as a print job that waits for its blanks', async () => {
    await consumer.handle(printRequested());

    const job = await findPrintJob();
    expect(job).toMatchObject({
      orderId: ORDER_ID,
      orderNumber: 'G4U-2026-000123',
      status: 'WAITING_FOR_BLANKS',
      expectedReadyDate: new Date('2026-12-16T00:00:00Z'),
      shipToStreet: 'Edisonweg 4',
      shipToPostalCode: '4382 NW',
      shipToCity: 'Vlissingen',
      shipToCountry: 'NL',
    });
  });

  it('saves every order line with its SKU, quantity and personalisation', async () => {
    await consumer.handle(printRequested());

    const job = await findPrintJob();
    expect(job?.items).toHaveLength(2);
    expect(job?.items[0]).toMatchObject({
      sku: 'MUG-WHT-330ML-001',
      quantity: 2,
      personalisationType: 'PHOTO',
      personalisationAssetUrl: 'https://cdn.gifts4u.local/uploads/photo-123.jpg',
      personalisationText: null,
    });
    expect(job?.items[1]).toMatchObject({
      sku: 'TSH-BLK-M-001',
      quantity: 1,
      personalisationType: 'TEXT',
      personalisationText: 'Happy birthday!',
      personalisationAssetUrl: null,
    });
  });

  it('stores that a print order has priority (B2B)', async () => {
    await consumer.handle(withData({ is_priority: true }));

    expect(await findPrintJob()).toMatchObject({ isPriority: true, isReprint: false, actionId: null });
  });

  it('stores a reprint with the Control Tower action that asked for it', async () => {
    await consumer.handle(printRequested());

    await consumer.handle(withData({ print_job_id: REPRINT_JOB_ID, is_reprint: true, action_id: ACTION_ID }));

    expect(await findPrintJob(REPRINT_JOB_ID)).toMatchObject({ isReprint: true, actionId: ACTION_ID });
  });
});

describe('PrintRequestConsumer when the blanks arrived first', () => {
  const delivered = (trackingNumber = 'JVGL0612345678901234') => {
    const event = shipmentDelivered();
    return new ShipmentConsumer(prisma).handle({ ...event, data: { ...event.data, tracking_number: trackingNumber } });
  };
  const deliveryOf = (trackingNumber = 'JVGL0612345678901234') =>
    prisma.blanksDelivery.findUniqueOrThrow({ where: { trackingNumber } });

  it('saves the print job as QUEUED and links the delivery to it', async () => {
    await delivered();

    await consumer.handle(printRequested());

    expect((await findPrintJob())?.status).toBe('QUEUED');
    expect((await deliveryOf()).printJobId).toBe(PRINT_JOB_ID);
  });

  it('uses a delivery for one print job only: the next print order of the order waits for its own blanks', async () => {
    await delivered();
    await consumer.handle(printRequested());

    await consumer.handle(withData({ print_job_id: REPRINT_JOB_ID, is_reprint: true, action_id: ACTION_ID }));

    expect((await findPrintJob(REPRINT_JOB_ID))?.status).toBe('WAITING_FOR_BLANKS');
  });

  it('queues a reprint whose own blanks arrived before its print order', async () => {
    await delivered();
    await consumer.handle(printRequested());
    await delivered('JVGL0699999999999999');

    await consumer.handle(withData({ print_job_id: REPRINT_JOB_ID, is_reprint: true, action_id: ACTION_ID }));

    expect((await findPrintJob(REPRINT_JOB_ID))?.status).toBe('QUEUED');
    expect((await deliveryOf('JVGL0699999999999999')).printJobId).toBe(REPRINT_JOB_ID);
  });

  it('does not use a waiting delivery for a duplicate print order', async () => {
    await consumer.handle(printRequested());
    await delivered();
    await delivered('JVGL0699999999999999');

    await consumer.handle(printRequested());

    expect((await deliveryOf('JVGL0699999999999999')).printJobId).toBeNull();
  });
});

describe('PrintRequestConsumer with a duplicate (US-PZ-01 AC3)', () => {
  it('saves the same print order only once', async () => {
    await consumer.handle(printRequested());
    await expect(consumer.handle(printRequested())).resolves.toBeUndefined();

    expect(await prisma.printJob.count()).toBe(1);
    expect(await prisma.printJobItem.count()).toBe(2);
  });

  it('logs the duplicate', async () => {
    await consumer.handle(printRequested());
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await consumer.handle(printRequested());

    expect(log).toHaveBeenLastCalledWith(expect.stringContaining(`Print job ${PRINT_JOB_ID} was already saved`));
  });
});

describe('PrintRequestConsumer with a reprint of an order PRINTZ does not know (US-PZ-05 AC3)', () => {
  const reprint = () => withData({ print_job_id: REPRINT_JOB_ID, is_reprint: true, action_id: ACTION_ID });
  /** Every print.failed in the outbox, as it will be published. */
  const printFailedEvents = async () =>
    (await prisma.outboxEvent.findMany({ where: { eventType: 'print.failed' } })).map((row) => JSON.parse(row.payload));

  let errorLog: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('does not save the reprint', async () => {
    await consumer.handle(reprint());

    expect(await prisma.printJob.count()).toBe(0);
    expect(await prisma.printJobItem.count()).toBe(0);
  });

  it('writes a print.failed with the reason to the outbox, matching the event contract', async () => {
    await consumer.handle(reprint());

    const events = await printFailedEvents();
    expect(events).toHaveLength(1);
    expect(PrintzEvent.safeParse(events[0]).success).toBe(true);
    expect(events[0]).toMatchObject({
      producer: 'PRINTZ',
      correlation_id: ORDER_ID,
      data: {
        print_job_id: REPRINT_JOB_ID,
        order_id: ORDER_ID,
        is_reprint: true,
        exception: {
          exception_type: 'PRINT_FAILED',
          problem_dimension: 'QUALITY',
          reason: 'Reprint refused: PRINTZ has no print job of order G4U-2026-000123',
        },
      },
    });
  });

  it('logs why the reprint is refused', async () => {
    await consumer.handle(reprint());

    expect(String(errorLog.mock.calls[0]?.[0])).toContain(`Refused reprint ${REPRINT_JOB_ID}: PRINTZ has no print job of order G4U-2026-000123`);
  });

  it('does not count a print job of another order', async () => {
    const otherOrderId = '0f1e2d3c-4b5a-4968-8776-655443322110';
    const otherJobId = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b';
    await consumer.handle({ ...withData({ print_job_id: otherJobId, order_id: otherOrderId }), correlation_id: otherOrderId });
    expect(await findPrintJob(otherJobId)).not.toBeNull();

    await consumer.handle(reprint());

    expect(await findPrintJob(REPRINT_JOB_ID)).toBeNull();
    expect(await printFailedEvents()).toHaveLength(1);
  });

  it('saves a reprint of an order PRINTZ printed before, without a print.failed', async () => {
    await consumer.handle(printRequested());

    await consumer.handle(reprint());

    expect(await findPrintJob(REPRINT_JOB_ID)).not.toBeNull();
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('still saves the first print order of a new order', async () => {
    await consumer.handle(printRequested());

    expect(await findPrintJob()).not.toBeNull();
    expect(await prisma.outboxEvent.count()).toBe(0);
  });
});

describe('PrintRequestConsumer with an invalid print order (US-PZ-01 AC2)', () => {
  /** The valid print order with the personalisation of its first item replaced (or removed with `undefined`). */
  const withPersonalisation = (personalisation: Record<string, unknown> | undefined) => {
    const event = printRequested();
    const [first, ...rest] = event.data.items;
    return withData({ items: [{ ...first, personalisation }, ...rest] });
  };
  const withoutEventId = () => {
    const event: Record<string, unknown> = printRequested();
    delete event.event_id;
    return event;
  };

  let errorLog: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['with an item without a personalisation', withPersonalisation(undefined)],
    ['with a TEXT personalisation without a text', withPersonalisation({ type: 'TEXT' })],
    ['with a PHOTO personalisation without an asset_url', withPersonalisation({ type: 'PHOTO' })],
    ['without an event_id', withoutEventId()],
    ['that does not come from the warehouse', { ...printRequested(), producer: 'WEBSHOP' }],
    [
      'with a SKU that is not in the fixed list, so it never gets stuck after printing',
      withData({ items: printRequested().data.items.map((item) => ({ ...item, sku: 'MUG-WHT-330ML-002' })) }),
    ],
  ])('does not save a print order %s', async (_case, message) => {
    await consumer.handle(message);

    expect(await prisma.printJob.count()).toBe(0);
    expect(await prisma.printJobItem.count()).toBe(0);
  });

  it('logs the event_id, the print_job_id and what is wrong', async () => {
    await consumer.handle(withPersonalisation({ type: 'PHOTO' }));

    const logged = String(errorLog.mock.calls[0]?.[0]);
    expect(logged).toContain(EVENT_ID);
    expect(logged).toContain(PRINT_JOB_ID);
    expect(logged).toContain('data.items[0].personalisation.asset_url');
  });

  it('resolves, so the message is acked instead of redelivered', async () => {
    await expect(consumer.handle(withPersonalisation(undefined))).resolves.toBeUndefined();
  });

  it('does not crash on something that is not a print order at all', async () => {
    await expect(consumer.handle('hello')).resolves.toBeUndefined();

    expect(String(errorLog.mock.calls[0]?.[0])).toContain('event_id unknown, print_job_id unknown');
  });
});

describe('PrintRequestConsumer behind the queue', () => {
  const body = () => JSON.stringify(printRequested());
  let fake: ReturnType<typeof fakeChannel>;

  beforeEach(async () => {
    fake = fakeChannel();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // No wait before a requeue: the test delivers the redelivery itself
    await consume(fake.connection, 'printz.print-requests', (msg) => consumer.handle(msg), 0);
  });

  it('acks the message after the print job is saved', async () => {
    const msg = message(body());

    await fake.deliver(msg);

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(await prisma.printJob.count()).toBe(1);
  });

  it('acks a redelivered print order that was already saved before a crash, without saving it again', async () => {
    await fake.deliver(message(body()));

    // PRINTZ crashed after saving but before the ack, so RabbitMQ delivers it again
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.printJob.count()).toBe(1);
  });

  it('requeues the message when saving fails, and saves it once on the redelivery', async () => {
    // The database is briefly unavailable
    jest.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database is locked'));

    const first = message(body());
    await fake.deliver(first);
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.nack).toHaveBeenCalledWith(first, false, true);
    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.printJob.count()).toBe(1);
  });

  it('acks and drops a print order without a personalisation instead of requeueing it (US-PZ-01 AC2)', async () => {
    const event = printRequested();
    const [first, ...rest] = event.data.items;
    const invalid = message(
      JSON.stringify({ ...event, data: { ...event.data, items: [{ ...first, personalisation: undefined }, ...rest] } }),
    );

    await fake.deliver(invalid);

    expect(fake.channel.ack).toHaveBeenCalledWith(invalid);
    expect(fake.channel.nack).not.toHaveBeenCalled();
    expect(await prisma.printJob.count()).toBe(0);
  });
});

describe('PrintRequestConsumer planning (US-PZ-06 AC2)', () => {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const today = () => startOfUtcDay(new Date());
  const tomorrow = () => new Date(today().getTime() + MS_PER_DAY);

  it('plans a new print job today when today has free capacity', async () => {
    await consumer.handle(printRequested());

    expect((await findPrintJob())?.scheduledDate).toEqual(today());
  });

  it('plans a new print job on the next day with free capacity when today is full', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: today(), maxJobsPerDay: 1 } });
    // An earlier print job of the same order fills today
    await consumer.handle(withData({ print_job_id: REPRINT_JOB_ID }));

    await consumer.handle(printRequested());

    expect((await findPrintJob(REPRINT_JOB_ID))?.scheduledDate).toEqual(today());
    expect((await findPrintJob())?.scheduledDate).toEqual(tomorrow());
  });

  it('keeps the expected ready date of the print order', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: today(), maxJobsPerDay: 0 } });

    await consumer.handle(printRequested());

    expect(await findPrintJob()).toMatchObject({
      scheduledDate: tomorrow(),
      expectedReadyDate: new Date('2026-12-16T00:00:00Z'),
    });
  });
});
